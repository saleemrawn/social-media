import { faker } from '@faker-js/faker';
import {
  PASSWORD_MAX_BYTES,
  type ApiErrorBody,
  type ForgotPasswordRequest,
  type ForgotPasswordResponse,
  type ResetPasswordRequest,
} from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { TEST_PASSWORD, createResetToken, createUser } from '../../../test/factories.js';
import { resetTokenFrom, sentMail } from '../../../test/mail.js';
import {
  connectAs,
  disconnectClients,
  disconnection,
  startTestServer,
} from '../../../test/socket.js';
import { createApp } from '../../app.js';
import { config } from '../../core/config.js';
import { prisma } from '../../core/db.js';
import { isUserConnected } from '../../core/realtime/index.js';
import type { User } from '../../generated/prisma/client.js';
import { hashOpaqueToken } from './opaqueToken.js';
import { issueRefreshToken } from './refreshTokens.js';

const app = createApp();
const NEW_PASSWORD = 'A brand new passphrase 1';
const GENERIC_MESSAGE = "If an account matches, we've emailed a reset link.";
const RESET_SUBJECT = 'Reset your Odin password';
const CHANGED_SUBJECT = 'Your Odin password was changed';

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function forgotPassword(body: ForgotPasswordRequest | Record<string, unknown>) {
  return request(app).post('/api/auth/forgot-password').send(body);
}

function resetPassword(body: ResetPasswordRequest | Record<string, unknown>) {
  return request(app).post('/api/auth/reset-password').send(body);
}

function login(identifier: string, password: string) {
  return request(app).post('/api/auth/login').send({ identifier, password });
}

/** Requests a reset for `user` and returns the token from the emailed link. */
async function requestResetToken(user: Pick<User, 'email' | 'username'>): Promise<string> {
  await forgotPassword({ email: user.email, username: user.username });
  const mail = sentMail().at(-1);
  if (!mail) throw new Error('No reset email was sent');
  return resetTokenFrom(mail);
}

function storedAccount(id: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id },
    select: { passwordHash: true, deactivatedAt: true, emailVerifiedAt: true },
  });
}

beforeAll(() => {
  faker.seed(4021);
});

describe('POST /api/auth/forgot-password', () => {
  test('gives the same generic 200 for a match, a wrong username and an unknown email', async () => {
    const user = await createUser();
    const other = await createUser();

    const responses = await Promise.all([
      forgotPassword({ email: user.email, username: user.username }),
      forgotPassword({ email: user.email, username: other.username }),
      forgotPassword({ email: 'nobody@example.com', username: user.username }),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ message: GENERIC_MESSAGE } satisfies ForgotPasswordResponse);
    }
  });

  test('emails a reset link to the account on a match', async () => {
    const user = await createUser();

    await forgotPassword({ email: user.email, username: user.username });

    expect(sentMail()).toHaveLength(1);
    const [mail] = sentMail();
    expect(mail?.to).toBe(user.email);
    expect(mail?.from).toBe(config.mailFrom);
    expect(mail?.subject).toBe(RESET_SUBJECT);
    for (const body of [mail?.text, mail?.html]) {
      expect(body).toContain(`@${user.username}`);
      expect(body).toContain(`${config.appUrl}/reset-password?token=`);
      expect(body).toContain('30 minutes');
      expect(body).toContain(
        "If you didn't request this, ignore this email — your password hasn't changed.",
      );
    }
  });

  test('sends nothing for a wrong username or an unknown email', async () => {
    const user = await createUser();
    const other = await createUser();

    await forgotPassword({ email: user.email, username: other.username });
    await forgotPassword({ email: 'nobody@example.com', username: user.username });

    expect(sentMail()).toEqual([]);
    expect(await prisma.passwordResetToken.count()).toBe(0);
  });

  test('matches the email and username case-insensitively', async () => {
    const user = await createUser();

    await forgotPassword({
      email: ` ${user.email.toUpperCase()} `,
      username: user.username.toUpperCase(),
    });

    expect(sentMail().map((mail) => mail.to)).toEqual([user.email]);
  });

  test('matches a deactivated account', async () => {
    const user = await createUser({ deactivatedAt: new Date() });

    await forgotPassword({ email: user.email, username: user.username });

    expect(sentMail().map((mail) => mail.to)).toEqual([user.email]);
  });

  test('matches an account whose email is unverified', async () => {
    const user = await createUser({ emailVerifiedAt: null });

    await forgotPassword({ email: user.email, username: user.username });

    expect(sentMail().map((mail) => mail.to)).toEqual([user.email]);
  });

  test('never sends a reset link to a pending email address', async () => {
    const user = await createUser({ pendingEmail: 'pending@example.com' });

    const res = await forgotPassword({ email: 'pending@example.com', username: user.username });

    expect(res.status).toBe(200);
    expect(sentMail()).toEqual([]);
  });

  test('stores only the hash of the token, with the configured expiry', async () => {
    const user = await createUser();
    const before = Date.now();

    const token = await requestResetToken(user);

    const rows = await prisma.passwordResetToken.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(hashOpaqueToken(token));
    expect(rows[0]?.tokenHash).not.toBe(token);
    const expiresAt = rows[0]?.expiresAt.getTime() ?? 0;
    expect(expiresAt).toBeGreaterThanOrEqual(before + config.resetTokenTtlMs);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + config.resetTokenTtlMs);
  });

  test('a new request invalidates the previous token', async () => {
    const user = await createUser();
    const first = await requestResetToken(user);
    const second = await requestResetToken(user);

    const stale = await resetPassword({ token: first, newPassword: NEW_PASSWORD });

    expect(stale.status).toBe(400);
    expect(errorOf(stale).code).toBe('INVALID_RESET_TOKEN');
    expect(await prisma.passwordResetToken.count({ where: { userId: user.id } })).toBe(1);
    expect((await resetPassword({ token: second, newPassword: NEW_PASSWORD })).status).toBe(204);
  });

  test('the current password keeps working until a link is used', async () => {
    const user = await createUser();

    await requestResetToken(user);

    expect((await login(user.username, TEST_PASSWORD)).status).toBe(200);
  });

  test.each([
    ['email is missing', { username: 'ada' }, 'email'],
    ['email is empty', { email: '  ', username: 'ada' }, 'email'],
    ['username is missing', { email: 'ada@example.com' }, 'username'],
    ['username is not a string', { email: 'ada@example.com', username: 42 }, 'username'],
  ])('responds 400 VALIDATION_ERROR when %s', async (_case, body, field) => {
    const res = await forgotPassword(body);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res).details).toEqual([{ field, message: expect.any(String) as string }]);
  });
});

describe('POST /api/auth/reset-password', () => {
  test('sets the new password: it logs in and the old one no longer does', async () => {
    const user = await createUser();
    const token = await requestResetToken(user);

    const res = await resetPassword({ token, newPassword: NEW_PASSWORD });

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    expect((await login(user.username, NEW_PASSWORD)).status).toBe(200);
    expect((await login(user.username, TEST_PASSWORD)).status).toBe(401);
  });

  test('a token works only once', async () => {
    const user = await createUser();
    const token = await requestResetToken(user);
    await resetPassword({ token, newPassword: NEW_PASSWORD });

    const again = await resetPassword({ token, newPassword: 'Yet another passphrase 1' });

    expect(again.status).toBe(400);
    expect(errorOf(again).code).toBe('INVALID_RESET_TOKEN');
    expect((await login(user.username, NEW_PASSWORD)).status).toBe(200);
  });

  test('rejects an expired token', async () => {
    const user = await createUser();
    const token = await requestResetToken(user);
    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await resetPassword({ token, newPassword: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('INVALID_RESET_TOKEN');
    expect((await login(user.username, TEST_PASSWORD)).status).toBe(200);
  });

  test('rejects an unknown token', async () => {
    await createUser();

    const res = await resetPassword({ token: 'not-a-real-token', newPassword: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('INVALID_RESET_TOKEN');
  });

  test('marks the token used and deletes the other reset tokens of that user', async () => {
    const user = await createUser();
    const token = await requestResetToken(user);
    await createResetToken(user.id);

    await resetPassword({ token, newPassword: NEW_PASSWORD });

    const rows = await prisma.passwordResetToken.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(hashOpaqueToken(token));
    expect(rows[0]?.usedAt).toBeInstanceOf(Date);
  });

  test('revokes every refresh token (signs out everywhere)', async () => {
    const user = await createUser();
    await issueRefreshToken(prisma, user.id);
    await issueRefreshToken(prisma, user.id);
    const token = await requestResetToken(user);

    await resetPassword({ token, newPassword: NEW_PASSWORD });

    const live = await prisma.refreshToken.count({ where: { userId: user.id, revokedAt: null } });
    expect(live).toBe(0);
  });

  test('disconnects the user’s open sockets and leaves other users connected', async () => {
    const testServer = await startTestServer();
    try {
      const [user, other] = await Promise.all([createUser(), createUser()]);
      const token = await requestResetToken(user);
      const userSocket = await connectAs(testServer.url, user);
      const otherSocket = await connectAs(testServer.url, other);
      const closed = disconnection(userSocket);

      const res = await request(testServer.server)
        .post('/api/auth/reset-password')
        .send({ token, newPassword: NEW_PASSWORD });

      expect(res.status).toBe(204);
      await expect(closed).resolves.toBe('io server disconnect');
      expect(otherSocket.connected).toBe(true);
      expect(isUserConnected(other.id)).toBe(true);
    } finally {
      disconnectClients();
      await testServer.close();
    }
  });

  test('reactivates a deactivated account', async () => {
    const user = await createUser({ deactivatedAt: new Date() });
    const token = await requestResetToken(user);

    await resetPassword({ token, newPassword: NEW_PASSWORD });

    expect((await storedAccount(user.id)).deactivatedAt).toBeNull();
    expect((await login(user.username, NEW_PASSWORD)).status).toBe(200);
  });

  test('verifies an unverified email: the link proves control of that inbox', async () => {
    const user = await createUser({ emailVerifiedAt: null });
    const token = await requestResetToken(user);

    await resetPassword({ token, newPassword: NEW_PASSWORD });

    expect((await storedAccount(user.id)).emailVerifiedAt).toBeInstanceOf(Date);
  });

  test('keeps an existing verification date', async () => {
    const verifiedAt = new Date('2026-01-02T03:04:05.000Z');
    const user = await createUser({ emailVerifiedAt: verifiedAt });
    const token = await requestResetToken(user);

    await resetPassword({ token, newPassword: NEW_PASSWORD });

    expect((await storedAccount(user.id)).emailVerifiedAt).toEqual(verifiedAt);
  });

  test('emails the account that its password was changed', async () => {
    const user = await createUser();
    const token = await requestResetToken(user);

    await resetPassword({ token, newPassword: NEW_PASSWORD });

    const mail = sentMail().at(-1);
    expect(mail?.to).toBe(user.email);
    expect(mail?.subject).toBe(CHANGED_SUBJECT);
    expect(mail?.text).toContain(`@${user.username}`);
  });

  test('sends no mail when the token is rejected', async () => {
    await createUser();

    await resetPassword({ token: 'not-a-real-token', newPassword: NEW_PASSWORD });

    expect(sentMail()).toEqual([]);
  });

  test('two concurrent resets with one token: exactly one succeeds', async () => {
    const user = await createUser();
    const token = await requestResetToken(user);

    const results = await Promise.all([
      resetPassword({ token, newPassword: NEW_PASSWORD }),
      resetPassword({ token, newPassword: 'Yet another passphrase 1' }),
    ]);

    expect(results.map((res) => res.status).sort()).toEqual([204, 400]);
  });

  test.each([
    ['token is missing', { newPassword: NEW_PASSWORD }],
    ['token is empty', { token: '', newPassword: NEW_PASSWORD }],
    ['token is not a string', { token: 42, newPassword: NEW_PASSWORD }],
  ])('responds 400 VALIDATION_ERROR when %s', async (_case, body) => {
    const res = await resetPassword(body);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res).details).toEqual([
      { field: 'token', message: expect.any(String) as string },
    ]);
  });

  test.each([
    ['newPassword is missing', {}],
    ['newPassword is too short', { newPassword: 'short' }],
    ['newPassword lacks a character class', { newPassword: 'no-uppercase-1' }],
    ['newPassword is over the byte limit', { newPassword: 'a'.repeat(PASSWORD_MAX_BYTES + 1) }],
  ])('responds 400 VALIDATION_ERROR when %s, and the token stays usable', async (_case, body) => {
    const user = await createUser();
    const token = await requestResetToken(user);
    const hashBefore = (await storedAccount(user.id)).passwordHash;

    const res = await resetPassword({ token, ...body });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res).details).toEqual([
      { field: 'newPassword', message: expect.any(String) as string },
    ]);
    expect((await storedAccount(user.id)).passwordHash).toBe(hashBefore);
    expect((await resetPassword({ token, newPassword: NEW_PASSWORD })).status).toBe(204);
  });
});
