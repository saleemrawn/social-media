import { faker } from '@faker-js/faker';
import type { ApiErrorBody, ChangeEmailRequest, EmailStatus } from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { TEST_PASSWORD, createResetToken, createUser } from '../../../test/factories.js';
import { sentMail, verificationTokenFrom } from '../../../test/mail.js';
import { createApp } from '../../app.js';
import { prisma } from '../../core/db.js';
import type { User } from '../../generated/prisma/client.js';

const app = createApp();
const VERIFY_SUBJECT = 'Verify your Odin email';
const NOTICE_SUBJECT = 'Your Odin email change';
const NEW_EMAIL = 'next@example.com';

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function changeEmail(
  user: Pick<User, 'id'>,
  body: Partial<ChangeEmailRequest> | Record<string, unknown>,
) {
  return request(app).patch('/api/me/email').set(authHeader(user)).send(body);
}

/** A change confirmed with the factory password. */
function changeTo(user: Pick<User, 'id'>, email: string) {
  return changeEmail(user, { email, currentPassword: TEST_PASSWORD });
}

function cancelPending(user: Pick<User, 'id'>) {
  return request(app).delete('/api/me/email/pending').set(authHeader(user));
}

function verifyEmail(token: string) {
  return request(app).post('/api/auth/verify-email').send({ token });
}

function resend(user: Pick<User, 'id'>) {
  return request(app).post('/api/me/email/verification').set(authHeader(user));
}

function login(identifier: string) {
  return request(app).post('/api/auth/login').send({ identifier, password: TEST_PASSWORD });
}

function storedUser(id: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id },
    select: { email: true, pendingEmail: true, emailVerifiedAt: true },
  });
}

/** The verification token in the one email sent to `to`. */
function verificationTokenSentTo(to: string): string {
  const mail = sentMail().find((m) => m.to === to && m.subject === VERIFY_SUBJECT);
  if (!mail) throw new Error(`No verification email to ${to}`);
  return verificationTokenFrom(mail);
}

function expectInvalidToken(res: Response): void {
  expect(res.status).toBe(400);
  expect(errorOf(res).code).toBe('INVALID_VERIFICATION_TOKEN');
}

/** A verified user who has asked to move to NEW_EMAIL, with the pending link's token. */
async function userWithPendingChange() {
  const user = await createUser();
  expect((await changeTo(user, NEW_EMAIL)).status).toBe(200);
  return { user, token: verificationTokenSentTo(NEW_EMAIL) };
}

/** An unverified user with an outstanding link to their own address. */
async function unverifiedUserWithLink() {
  const user = await createUser({ emailVerifiedAt: null });
  expect((await resend(user)).status).toBe(204);
  return { user, token: verificationTokenSentTo(user.email) };
}

beforeAll(() => {
  faker.seed(5150);
});

describe('PATCH /api/me/email', () => {
  describe('validation', () => {
    test('requires auth', async () => {
      const res = await request(app)
        .patch('/api/me/email')
        .send({ email: NEW_EMAIL, currentPassword: TEST_PASSWORD });

      expect(res.status).toBe(401);
    });

    test.each([
      [{ currentPassword: TEST_PASSWORD }, 'email'],
      [{ email: 'not-an-email', currentPassword: TEST_PASSWORD }, 'email'],
      [{ email: 42, currentPassword: TEST_PASSWORD }, 'email'],
      [{ email: NEW_EMAIL }, 'currentPassword'],
      [{ email: NEW_EMAIL, currentPassword: '' }, 'currentPassword'],
    ])('responds 400 VALIDATION_ERROR for %j', async (body, field) => {
      const user = await createUser();

      const res = await changeEmail(user, body);

      expect(res.status).toBe(400);
      expect(errorOf(res).code).toBe('VALIDATION_ERROR');
      expect(errorOf(res).details).toEqual([{ field, message: expect.any(String) as string }]);
    });

    test('responds 400 on currentPassword for a wrong password and changes nothing', async () => {
      const user = await createUser();

      const res = await changeEmail(user, { email: NEW_EMAIL, currentPassword: 'wrong-password' });

      expect(res.status).toBe(400);
      expect(errorOf(res).details).toEqual([
        { field: 'currentPassword', message: 'Current password is incorrect' },
      ]);
      expect((await storedUser(user.id)).pendingEmail).toBeNull();
      expect(sentMail()).toHaveLength(0);
    });

    test('responds 409 on email when another account uses the address', async () => {
      const user = await createUser();
      const other = await createUser({ deactivatedAt: new Date() });

      const res = await changeTo(user, other.email);

      expect(res.status).toBe(409);
      expect(errorOf(res).code).toBe('CONFLICT');
      expect(errorOf(res).details).toEqual([
        { field: 'email', message: expect.any(String) as string },
      ]);
      expect((await storedUser(user.id)).pendingEmail).toBeNull();
      expect(sentMail()).toHaveLength(0);
    });

    test("allows an address that is only another account's pending address", async () => {
      await createUser({ pendingEmail: NEW_EMAIL });
      const user = await createUser();

      expect((await changeTo(user, NEW_EMAIL)).status).toBe(200);
    });

    test('normalises the address', async () => {
      const user = await createUser();

      const res = await changeTo(user, '  Next@Example.COM ');

      expect(res.status).toBe(200);
      expect((res.body as EmailStatus).pendingEmail).toBe(NEW_EMAIL);
    });
  });

  describe('on an unverified account', () => {
    test('replaces the email directly and mails a link to the new address only', async () => {
      const user = await createUser({ emailVerifiedAt: null });

      const res = await changeTo(user, NEW_EMAIL);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ email: NEW_EMAIL, pendingEmail: null, emailVerified: false });
      expect(await storedUser(user.id)).toEqual({
        email: NEW_EMAIL,
        pendingEmail: null,
        emailVerifiedAt: null,
      });
      expect(sentMail().map((m) => [m.to, m.subject])).toEqual([[NEW_EMAIL, VERIFY_SUBJECT]]);
    });

    test('is not blocked by the verification gate', async () => {
      const user = await createUser({ emailVerifiedAt: null });

      expect((await changeTo(user, NEW_EMAIL)).status).toBe(200);
    });

    test('kills the old link; the new one verifies the new address', async () => {
      const { user, token: oldToken } = await unverifiedUserWithLink();

      await changeTo(user, NEW_EMAIL);

      expectInvalidToken(await verifyEmail(oldToken));
      expect((await verifyEmail(verificationTokenSentTo(NEW_EMAIL))).status).toBe(204);
      const stored = await storedUser(user.id);
      expect(stored.email).toBe(NEW_EMAIL);
      expect(stored.emailVerifiedAt).toBeInstanceOf(Date);
    });

    test('deletes outstanding reset tokens', async () => {
      const user = await createUser({ emailVerifiedAt: null });
      const resetToken = await createResetToken(user.id);

      await changeTo(user, NEW_EMAIL);

      expect(await prisma.passwordResetToken.count({ where: { id: resetToken.id } })).toBe(0);
    });

    test('moves login to the new address at once', async () => {
      const user = await createUser({ emailVerifiedAt: null });

      await changeTo(user, NEW_EMAIL);

      expect((await login(NEW_EMAIL)).status).toBe(200);
      expect((await login(user.email)).status).toBe(401);
    });
  });

  describe('on a verified account', () => {
    test('stores a pending address and keeps the current email', async () => {
      const user = await createUser();

      const res = await changeTo(user, NEW_EMAIL);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ email: user.email, pendingEmail: NEW_EMAIL, emailVerified: true });
      const stored = await storedUser(user.id);
      expect(stored.email).toBe(user.email);
      expect(stored.pendingEmail).toBe(NEW_EMAIL);
      expect(stored.emailVerifiedAt).toBeInstanceOf(Date);
    });

    test('mails a link to the new address and a notice to the old one', async () => {
      const user = await createUser();

      await changeTo(user, NEW_EMAIL);

      expect(sentMail().map((m) => [m.to, m.subject])).toEqual([
        [NEW_EMAIL, VERIFY_SUBJECT],
        [user.email, NOTICE_SUBJECT],
      ]);
      const notice = sentMail()[1];
      expect(notice?.text).toContain(`@${user.username}`);
      expect(notice?.text).toContain(`A change of your Odin email to ${NEW_EMAIL} was requested.`);
    });

    test('keeps login and password reset on the old address until verified', async () => {
      const { user } = await userWithPendingChange();

      expect((await login(user.email)).status).toBe(200);
      expect((await login(NEW_EMAIL)).status).toBe(401);
      await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: NEW_EMAIL, username: user.username });
      expect(await prisma.passwordResetToken.count({ where: { userId: user.id } })).toBe(0);
    });

    test('swaps the address when the link is used', async () => {
      const { user, token } = await userWithPendingChange();

      expect((await verifyEmail(token)).status).toBe(204);

      const stored = await storedUser(user.id);
      expect(stored.email).toBe(NEW_EMAIL);
      expect(stored.pendingEmail).toBeNull();
      expect((await login(NEW_EMAIL)).status).toBe(200);
    });

    test('a second change supersedes the first pending link', async () => {
      const { user, token: first } = await userWithPendingChange();

      expect((await changeTo(user, 'other@example.com')).status).toBe(200);

      expectInvalidToken(await verifyEmail(first));
      expect((await storedUser(user.id)).pendingEmail).toBe('other@example.com');
      expect((await verifyEmail(verificationTokenSentTo('other@example.com'))).status).toBe(204);
      expect((await storedUser(user.id)).email).toBe('other@example.com');
    });

    test('re-submitting the pending address sends a fresh link and notice', async () => {
      const { user, token: first } = await userWithPendingChange();

      expect((await changeTo(user, NEW_EMAIL)).status).toBe(200);

      expect(sentMail()).toHaveLength(4);
      expectInvalidToken(await verifyEmail(first));
      const latest = sentMail().at(-2);
      if (!latest) throw new Error('No fresh link was sent');
      expect(latest.to).toBe(NEW_EMAIL);
      expect((await verifyEmail(verificationTokenFrom(latest))).status).toBe(204);
    });
  });

  describe('with the current address', () => {
    test('clears a pending change and kills its link, mailing nothing', async () => {
      const { user, token } = await userWithPendingChange();

      const res = await changeTo(user, user.email.toUpperCase());

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ email: user.email, pendingEmail: null, emailVerified: true });
      expect(sentMail()).toHaveLength(2);
      expectInvalidToken(await verifyEmail(token));
      expect((await storedUser(user.id)).email).toBe(user.email);
    });

    test("keeps an unverified user's own link", async () => {
      const { user, token } = await unverifiedUserWithLink();

      const res = await changeTo(user, user.email);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ email: user.email, pendingEmail: null, emailVerified: false });
      expect(sentMail()).toHaveLength(1);
      expect((await verifyEmail(token)).status).toBe(204);
    });
  });
});

describe('DELETE /api/me/email/pending', () => {
  test('requires auth', async () => {
    expect((await request(app).delete('/api/me/email/pending')).status).toBe(401);
  });

  test('cancels a pending change and kills its link', async () => {
    const { user, token } = await userWithPendingChange();

    const res = await cancelPending(user);

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    const stored = await storedUser(user.id);
    expect(stored.pendingEmail).toBeNull();
    expect(stored.email).toBe(user.email);
    expectInvalidToken(await verifyEmail(token));
  });

  test('responds 204 when nothing is pending', async () => {
    const user = await createUser();

    expect((await cancelPending(user)).status).toBe(204);
  });

  test("keeps an unverified user's own link", async () => {
    const { user, token } = await unverifiedUserWithLink();

    expect((await cancelPending(user)).status).toBe(204);

    expect((await verifyEmail(token)).status).toBe(204);
  });
});
