import { faker } from '@faker-js/faker';
import {
  PASSWORD_MAX_BYTES,
  type ApiErrorBody,
  type AuthResponse,
  type ChangePasswordRequest,
} from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { TEST_PASSWORD, createResetToken, createUser } from '../../../test/factories.js';
import {
  connectAs,
  disconnectClients,
  disconnection,
  startTestServer,
} from '../../../test/socket.js';
import { createApp } from '../../app.js';
import { verifyAccessToken } from '../../core/accessToken.js';
import { prisma } from '../../core/db.js';
import { isUserConnected } from '../../core/realtime/index.js';

const app = createApp();
const COOKIE_NAME = 'refresh_token';
const NEW_PASSWORD = 'A brand new passphrase 1';

function authBody(res: Response): AuthResponse {
  return res.body as AuthResponse;
}

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function refreshCookieHeader(res: Response): string | undefined {
  const header = res.headers['set-cookie'] as string[] | string | undefined;
  const cookies = header === undefined ? [] : Array.isArray(header) ? header : [header];
  return cookies.find((cookie) => cookie.startsWith(`${COOKIE_NAME}=`));
}

function refreshTokenFrom(res: Response): string {
  const value = refreshCookieHeader(res)
    ?.split(';')[0]
    ?.slice(COOKIE_NAME.length + 1);
  return value ? decodeURIComponent(value) : '';
}

function login(identifier: string, password: string) {
  return request(app).post('/api/auth/login').send({ identifier, password });
}

function postRefresh(token: string) {
  return request(app).post('/api/auth/refresh').set('Cookie', `${COOKIE_NAME}=${token}`);
}

function changePassword(
  user: { id: string },
  body: ChangePasswordRequest | Record<string, unknown>,
) {
  return request(app).patch('/api/me/password').set(authHeader(user)).send(body);
}

function storedHash(id: string): Promise<string> {
  return prisma.user
    .findUniqueOrThrow({ where: { id }, select: { passwordHash: true } })
    .then((user) => user.passwordHash);
}

beforeAll(() => {
  faker.seed(4015);
});

describe('PATCH /api/me/password', () => {
  test('responds 401 without a token', async () => {
    const res = await request(app)
      .patch('/api/me/password')
      .send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
  });

  test('signs the caller in with a new session and returns the current user', async () => {
    const user = await createUser();

    const res = await changePassword(user, {
      currentPassword: TEST_PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(authBody(res).user).toEqual({
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: null,
      isPrivate: false,
      email: user.email,
      emailVerified: true,
      pendingEmail: null,
    });
    expect(verifyAccessToken(authBody(res).accessToken)).toBe(user.id);
    expect(refreshCookieHeader(res)).toMatch(/Path=\/api\/auth(;|$)/);
    expect(refreshCookieHeader(res)).toMatch(/HttpOnly/);
  });

  test('the returned access token and refresh cookie both work', async () => {
    const user = await createUser();

    const res = await changePassword(user, {
      currentPassword: TEST_PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    const me = await request(app)
      .get('/api/me')
      .set('Authorization', `Bearer ${authBody(res).accessToken}`);
    expect(me.status).toBe(200);
    expect((await postRefresh(refreshTokenFrom(res))).status).toBe(200);
  });

  test('the new password logs in and the old one no longer does', async () => {
    const user = await createUser();

    await changePassword(user, { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });

    expect((await login(user.username, NEW_PASSWORD)).status).toBe(200);
    expect((await login(user.username, TEST_PASSWORD)).status).toBe(401);
  });

  test('revokes every refresh token issued before the change', async () => {
    const user = await createUser();
    const first = refreshTokenFrom(await login(user.username, TEST_PASSWORD));
    const second = refreshTokenFrom(await login(user.username, TEST_PASSWORD));

    await changePassword(user, { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });

    expect((await postRefresh(first)).status).toBe(401);
    expect((await postRefresh(second)).status).toBe(401);
    const live = await prisma.refreshToken.count({ where: { userId: user.id, revokedAt: null } });
    expect(live).toBe(1);
  });

  test("leaves other users' refresh tokens alone", async () => {
    const user = await createUser();
    const other = await createUser();
    const othersToken = refreshTokenFrom(await login(other.username, TEST_PASSWORD));

    await changePassword(user, { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });

    expect((await postRefresh(othersToken)).status).toBe(200);
  });

  test('deletes outstanding password reset tokens, and only for the caller', async () => {
    const user = await createUser();
    const other = await createUser();
    await createResetToken(user.id);
    await createResetToken(other.id);

    await changePassword(user, { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });

    expect(await prisma.passwordResetToken.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.passwordResetToken.count({ where: { userId: other.id } })).toBe(1);
  });

  test('disconnects the user’s open sockets and leaves other users connected', async () => {
    const testServer = await startTestServer();
    try {
      const [user, other] = await Promise.all([createUser(), createUser()]);
      const userSocket = await connectAs(testServer.url, user);
      const otherSocket = await connectAs(testServer.url, other);
      const closed = disconnection(userSocket);

      const res = await request(testServer.server)
        .patch('/api/me/password')
        .set(authHeader(user))
        .send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });

      expect(res.status).toBe(200);
      await expect(closed).resolves.toBe('io server disconnect');
      expect(otherSocket.connected).toBe(true);
      expect(isUserConnected(other.id)).toBe(true);
    } finally {
      disconnectClients();
      await testServer.close();
    }
  });

  test('responds 400 on currentPassword when it is wrong and keeps the password', async () => {
    const user = await createUser();
    const hashBefore = await storedHash(user.id);
    const session = refreshTokenFrom(await login(user.username, TEST_PASSWORD));

    const res = await changePassword(user, {
      currentPassword: 'not my password',
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(400);
    expect(errorOf(res)).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Invalid request',
      details: [{ field: 'currentPassword', message: 'Current password is incorrect' }],
    });
    expect(refreshCookieHeader(res)).toBeUndefined();
    expect(await storedHash(user.id)).toBe(hashBefore);
    expect((await postRefresh(session)).status).toBe(200);
  });

  test('rejects a new password equal to the current one', async () => {
    const user = await createUser();

    const res = await changePassword(user, {
      currentPassword: TEST_PASSWORD,
      newPassword: TEST_PASSWORD,
    });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([
      {
        field: 'newPassword',
        message: 'New password must be different from your current password',
      },
    ]);
  });

  test.each([
    ['newPassword is missing', { currentPassword: TEST_PASSWORD }, 'newPassword'],
    [
      'newPassword is not a string',
      { currentPassword: TEST_PASSWORD, newPassword: 12345678 },
      'newPassword',
    ],
    [
      'newPassword is too short',
      { currentPassword: TEST_PASSWORD, newPassword: 'short' },
      'newPassword',
    ],
    [
      'newPassword lacks a character class',
      { currentPassword: TEST_PASSWORD, newPassword: 'no-uppercase-1' },
      'newPassword',
    ],
    [
      'newPassword is over the byte limit',
      { currentPassword: TEST_PASSWORD, newPassword: 'a'.repeat(PASSWORD_MAX_BYTES + 1) },
      'newPassword',
    ],
    ['currentPassword is missing', { newPassword: NEW_PASSWORD }, 'currentPassword'],
    [
      'currentPassword is empty',
      { currentPassword: '', newPassword: NEW_PASSWORD },
      'currentPassword',
    ],
    [
      'currentPassword is not a string',
      { currentPassword: null, newPassword: NEW_PASSWORD },
      'currentPassword',
    ],
  ])('responds 400 VALIDATION_ERROR when %s', async (_case, body, field) => {
    const user = await createUser();
    const hashBefore = await storedHash(user.id);

    const res = await changePassword(user, body);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res).details).toEqual([{ field, message: expect.any(String) as string }]);
    expect(await storedHash(user.id)).toBe(hashBefore);
  });
});
