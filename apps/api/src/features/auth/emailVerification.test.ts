import { faker } from '@faker-js/faker';
import type { ApiErrorBody, AuthResponse, VerifyEmailRequest } from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import {
  TEST_PASSWORD,
  createResetToken,
  createUser,
  createVerificationToken,
} from '../../../test/factories.js';
import { sentMail, verificationTokenFrom } from '../../../test/mail.js';
import { createApp } from '../../app.js';
import { config } from '../../core/config.js';
import { prisma } from '../../core/db.js';
import type { User } from '../../generated/prisma/client.js';
import { hashOpaqueToken } from './opaqueToken.js';

const app = createApp();
const VERIFY_SUBJECT = 'Verify your Odin email';
const HOUR_MS = 60 * 60 * 1000;

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function register(overrides: Record<string, unknown> = {}) {
  return request(app)
    .post('/api/auth/register')
    .send({
      username: 'new_user',
      email: 'new.user@example.com',
      password: 'Correct horse battery 1',
      displayName: 'New User',
      ...overrides,
    });
}

function verifyEmail(body: VerifyEmailRequest | Record<string, unknown>) {
  return request(app).post('/api/auth/verify-email').send(body);
}

function resend(user: Pick<User, 'id'>) {
  return request(app).post('/api/me/email/verification').set(authHeader(user));
}

function login(identifier: string) {
  return request(app).post('/api/auth/login').send({ identifier, password: TEST_PASSWORD });
}

/** The token in the newest email sent, which must be a verification email to `to`. */
function lastVerificationToken(to: string): string {
  const mail = sentMail().at(-1);
  if (!mail) throw new Error('No email was sent');
  expect(mail.to).toBe(to);
  expect(mail.subject).toBe(VERIFY_SUBJECT);
  return verificationTokenFrom(mail);
}

/** Resends a link to `user` and returns the token from the email. */
async function resendToken(user: Pick<User, 'id'>, to: string): Promise<string> {
  expect((await resend(user)).status).toBe(204);
  return lastVerificationToken(to);
}

function storedUser(id: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id },
    select: { email: true, pendingEmail: true, emailVerifiedAt: true },
  });
}

function expectInvalidToken(res: Response): void {
  expect(res.status).toBe(400);
  expect(errorOf(res).code).toBe('INVALID_VERIFICATION_TOKEN');
}

beforeAll(() => {
  faker.seed(5100);
});

describe('register (spec 5.10)', () => {
  test('emails a verification link and leaves the account unverified', async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect((res.body as AuthResponse).user.emailVerified).toBe(false);
    expect(sentMail()).toHaveLength(1);
    const [mail] = sentMail();
    expect(mail?.from).toBe(config.mailFrom);
    for (const body of [mail?.text, mail?.html]) {
      expect(body).toContain('@new_user');
      expect(body).toContain(`${new URL('/verify-email', config.appUrl).toString()}?token=`);
      expect(body).toContain('24 hours');
    }
    const token = lastVerificationToken('new.user@example.com');
    const { id } = (res.body as AuthResponse).user;
    expect((await storedUser(id)).emailVerifiedAt).toBeNull();
    expect(token).toMatch(/^[\w-]{43}$/);
  });

  test('stores only the hash, bound to the email, expiring in 24 hours', async () => {
    const before = Date.now();
    const res = await register({ email: 'Mixed.Case@Example.com' });
    const token = lastVerificationToken('mixed.case@example.com');

    const rows = await prisma.emailVerificationToken.findMany({
      where: { userId: (res.body as AuthResponse).user.id },
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(hashOpaqueToken(token));
    expect(rows[0]?.email).toBe('mixed.case@example.com');
    expect(rows[0]?.usedAt).toBeNull();
    const ttl = (rows[0]?.expiresAt.getTime() ?? 0) - before;
    expect(ttl).toBeGreaterThan(24 * HOUR_MS - 60_000);
    expect(ttl).toBeLessThanOrEqual(24 * HOUR_MS + 60_000);
  });

  test('sends nothing when registration fails', async () => {
    const taken = await createUser();

    expect((await register({ email: taken.email })).status).toBe(409);

    expect(sentMail()).toHaveLength(0);
  });
});

describe('POST /api/auth/verify-email', () => {
  test('verifies the account without auth and answers 204', async () => {
    const res = await register();
    const token = lastVerificationToken('new.user@example.com');

    const verified = await verifyEmail({ token });

    expect(verified.status).toBe(204);
    expect(verified.body).toEqual({});
    const user = await storedUser((res.body as AuthResponse).user.id);
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
    expect(user.email).toBe('new.user@example.com');
  });

  test('works only once', async () => {
    await register();
    const token = lastVerificationToken('new.user@example.com');

    expect((await verifyEmail({ token })).status).toBe(204);
    expectInvalidToken(await verifyEmail({ token }));
  });

  test('rejects an unknown token', async () => {
    expectInvalidToken(await verifyEmail({ token: 'not-a-real-token' }));
  });

  test('rejects an expired token and leaves the account unverified', async () => {
    const user = await createUser({ emailVerifiedAt: null });
    const token = await resendToken(user, user.email);
    await prisma.emailVerificationToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expectInvalidToken(await verifyEmail({ token }));

    expect((await storedUser(user.id)).emailVerifiedAt).toBeNull();
  });

  test('rejects a token for an address the account no longer uses', async () => {
    const user = await createUser({ emailVerifiedAt: null });
    const token = await resendToken(user, user.email);
    await prisma.user.update({ where: { id: user.id }, data: { email: 'replaced@example.com' } });

    expectInvalidToken(await verifyEmail({ token }));

    const stored = await storedUser(user.id);
    expect(stored.emailVerifiedAt).toBeNull();
    expect(stored.email).toBe('replaced@example.com');
  });

  test.each([{}, { token: '' }, { token: 42 }])(
    'responds 400 VALIDATION_ERROR for %j',
    async (body) => {
      const res = await verifyEmail(body);

      expect(res.status).toBe(400);
      expect(errorOf(res).code).toBe('VALIDATION_ERROR');
      expect(errorOf(res).details).toEqual([
        { field: 'token', message: expect.any(String) as string },
      ]);
    },
  );

  test("marks the token used and deletes the user's other tokens", async () => {
    const user = await createUser({ emailVerifiedAt: null });
    const token = await resendToken(user, user.email);
    const other = await createVerificationToken(user.id, user.email);
    const bystander = await createUser({ emailVerifiedAt: null });
    const bystanderToken = await createVerificationToken(bystander.id, bystander.email);

    expect((await verifyEmail({ token })).status).toBe(204);

    const rows = await prisma.emailVerificationToken.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(hashOpaqueToken(token));
    expect(rows[0]?.usedAt).toBeInstanceOf(Date);
    expect(rows.some((row) => row.id === other.id)).toBe(false);
    expect(await prisma.emailVerificationToken.count({ where: { id: bystanderToken.id } })).toBe(1);
  });

  describe('for a pending address', () => {
    async function userWithPendingEmail(pendingEmail = 'next@example.com') {
      const user = await createUser({ pendingEmail });
      const token = await resendToken(user, pendingEmail);
      return { user, token, pendingEmail };
    }

    test('swaps the email, clears the pending address and verifies it', async () => {
      const { user, token } = await userWithPendingEmail();
      const resetToken = await createResetToken(user.id);
      const before = Date.now();

      expect((await verifyEmail({ token })).status).toBe(204);

      const stored = await storedUser(user.id);
      expect(stored.email).toBe('next@example.com');
      expect(stored.pendingEmail).toBeNull();
      expect(stored.emailVerifiedAt?.getTime()).toBeGreaterThanOrEqual(before - 1000);
      expect(await prisma.passwordResetToken.count({ where: { id: resetToken.id } })).toBe(0);
    });

    test('moves login from the old address to the new one', async () => {
      const { user, token } = await userWithPendingEmail();
      expect((await login(user.email)).status).toBe(200);

      await verifyEmail({ token });

      expect((await login('next@example.com')).status).toBe(200);
      expect((await login(user.email)).status).toBe(401);
    });

    test('responds 409 when another account took the address meanwhile', async () => {
      const { user, token } = await userWithPendingEmail();
      await createUser({ email: 'next@example.com' });

      const res = await verifyEmail({ token });

      expect(res.status).toBe(409);
      expect(errorOf(res).code).toBe('CONFLICT');
      const stored = await storedUser(user.id);
      expect(stored.email).toBe(user.email);
      expect(stored.pendingEmail).toBe('next@example.com');
      const row = await prisma.emailVerificationToken.findUniqueOrThrow({
        where: { tokenHash: hashOpaqueToken(token) },
      });
      expect(row.usedAt).toBeNull();
    });

    test('rejects a pending-address token once that change was cancelled', async () => {
      const { user, token } = await userWithPendingEmail();
      await prisma.user.update({ where: { id: user.id }, data: { pendingEmail: null } });

      expectInvalidToken(await verifyEmail({ token }));

      expect((await storedUser(user.id)).email).toBe(user.email);
    });
  });
});

describe('POST /api/me/email/verification', () => {
  test('requires auth', async () => {
    const res = await request(app).post('/api/me/email/verification');

    expect(res.status).toBe(401);
  });

  test('responds 409 when there is nothing to verify', async () => {
    const user = await createUser({ emailVerifiedAt: new Date(), pendingEmail: null });

    const res = await resend(user);

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe('CONFLICT');
    expect(sentMail()).toHaveLength(0);
  });

  test('sends a link to an unverified email', async () => {
    const user = await createUser({ emailVerifiedAt: null });

    const token = await resendToken(user, user.email);

    expect(sentMail()).toHaveLength(1);
    expect(sentMail()[0]?.text).toContain(`@${user.username}`);
    expect((await verifyEmail({ token })).status).toBe(204);
    expect((await storedUser(user.id)).emailVerifiedAt).toBeInstanceOf(Date);
  });

  test('sends the link to a pending address rather than the current email', async () => {
    const user = await createUser({ emailVerifiedAt: null, pendingEmail: 'next@example.com' });

    await resendToken(user, 'next@example.com');

    expect(sentMail()).toHaveLength(1);
  });

  test('invalidates the previous link', async () => {
    const user = await createUser({ emailVerifiedAt: null });
    const first = await resendToken(user, user.email);
    const second = await resendToken(user, user.email);

    expectInvalidToken(await verifyEmail({ token: first }));
    expect((await verifyEmail({ token: second })).status).toBe(204);
  });

  test('prunes used and expired tokens', async () => {
    const user = await createUser({ emailVerifiedAt: null });
    await createVerificationToken(user.id, user.email, { usedAt: new Date() });
    await createVerificationToken(user.id, user.email, { expiresAt: new Date(Date.now() - 1) });

    const token = await resendToken(user, user.email);

    const rows = await prisma.emailVerificationToken.findMany({ where: { userId: user.id } });
    expect(rows.map((row) => row.tokenHash)).toEqual([hashOpaqueToken(token)]);
  });
});
