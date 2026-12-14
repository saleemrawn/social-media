import { faker } from '@faker-js/faker';
import {
  PASSWORD_MAX_BYTES,
  type ApiErrorBody,
  type AuthResponse,
  type ReactivateRequest,
} from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { TEST_PASSWORD, createResetToken, createUser } from '../../../test/factories.js';
import { createApp } from '../../app.js';
import { verifyAccessToken } from '../../core/accessToken.js';
import { prisma } from '../../core/db.js';
import type { User } from '../../generated/prisma/client.js';
import { issueRefreshToken } from './refreshTokens.js';

const app = createApp();
const COOKIE_NAME = 'refresh_token';
const NEW_PASSWORD = 'A brand new passphrase 1';
const INVALID_CREDENTIALS = {
  code: 'UNAUTHORIZED',
  message: 'Invalid username, email or password',
};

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

function reactivate(body: ReactivateRequest | Record<string, unknown>) {
  return request(app).post('/api/auth/reactivate').send(body);
}

function validBody(user: { email: string }): ReactivateRequest {
  return { email: user.email, currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD };
}

function login(identifier: string, password: string) {
  return request(app).post('/api/auth/login').send({ identifier, password });
}

function postRefresh(token: string) {
  return request(app).post('/api/auth/refresh').set('Cookie', `${COOKIE_NAME}=${token}`);
}

function storedAccount(id: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id },
    select: { passwordHash: true, deactivatedAt: true },
  });
}

function createDeactivatedUser(): Promise<User> {
  return createUser({ deactivatedAt: new Date() });
}

beforeAll(() => {
  faker.seed(4018);
});

describe('POST /api/auth/reactivate', () => {
  test('restores the account, signs the user in and returns the current user', async () => {
    const user = await createDeactivatedUser();

    const res = await reactivate(validBody(user));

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
    expect((await storedAccount(user.id)).deactivatedAt).toBeNull();
  });

  test('the returned access token and refresh cookie both work', async () => {
    const user = await createDeactivatedUser();

    const res = await reactivate(validBody(user));

    const me = await request(app)
      .get('/api/me')
      .set('Authorization', `Bearer ${authBody(res).accessToken}`);
    expect(me.status).toBe(200);
    expect((await postRefresh(refreshTokenFrom(res))).status).toBe(200);
  });

  test('the new password logs in and the old one no longer does', async () => {
    const user = await createDeactivatedUser();

    await reactivate(validBody(user));

    expect((await login(user.username, NEW_PASSWORD)).status).toBe(200);
    expect((await login(user.username, TEST_PASSWORD)).status).toBe(401);
  });

  test('matches the email case-insensitively, ignoring surrounding spaces', async () => {
    const user = await createUser({ email: 'back@example.com', deactivatedAt: new Date() });

    const res = await reactivate({ ...validBody(user), email: '  Back@Example.COM ' });

    expect(res.status).toBe(200);
  });

  test('revokes refresh tokens left over from before deactivation', async () => {
    const user = await createDeactivatedUser();
    const leftover = await issueRefreshToken(prisma, user.id);

    await reactivate(validBody(user));

    expect((await postRefresh(leftover.token)).status).toBe(401);
    const live = await prisma.refreshToken.count({ where: { userId: user.id, revokedAt: null } });
    expect(live).toBe(1);
  });

  test('deletes outstanding password reset tokens', async () => {
    const user = await createDeactivatedUser();
    await createResetToken(user.id);

    await reactivate(validBody(user));

    expect(await prisma.passwordResetToken.count({ where: { userId: user.id } })).toBe(0);
  });

  test.each([
    ['the email is unknown', { email: 'nobody@example.com' }],
    ['the password is wrong', { currentPassword: 'not the password' }],
  ])('responds the generic 401 when %s', async (_case, override) => {
    const user = await createDeactivatedUser();
    const before = await storedAccount(user.id);

    const res = await reactivate({ ...validBody(user), ...override });

    expect(res.status).toBe(401);
    expect(errorOf(res)).toEqual(INVALID_CREDENTIALS);
    expect(refreshCookieHeader(res)).toBeUndefined();
    expect(await storedAccount(user.id)).toEqual(before);
  });

  test('responds the same generic 401 for an active account, and changes nothing', async () => {
    const user = await createUser();
    const before = await storedAccount(user.id);

    const res = await reactivate(validBody(user));

    expect(res.status).toBe(401);
    expect(errorOf(res)).toEqual(INVALID_CREDENTIALS);
    expect(await storedAccount(user.id)).toEqual(before);
  });

  test('lets only one of two concurrent reactivations through', async () => {
    const user = await createDeactivatedUser();

    const responses = await Promise.all([
      reactivate(validBody(user)),
      reactivate({ ...validBody(user), newPassword: 'Another new passphrase 1' }),
    ]);

    expect(responses.map((res) => res.status).sort()).toEqual([200, 401]);
  });

  test('rejects a new password equal to the current one', async () => {
    const user = await createDeactivatedUser();

    const res = await reactivate({ ...validBody(user), newPassword: TEST_PASSWORD });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([
      {
        field: 'newPassword',
        message: 'New password must be different from your current password',
      },
    ]);
  });

  test.each([
    ['email is missing', { email: undefined }, 'email'],
    ['email is empty', { email: '  ' }, 'email'],
    ['email is not a string', { email: 42 }, 'email'],
    ['currentPassword is missing', { currentPassword: undefined }, 'currentPassword'],
    ['currentPassword is empty', { currentPassword: '' }, 'currentPassword'],
    ['newPassword is missing', { newPassword: undefined }, 'newPassword'],
    ['newPassword is too short', { newPassword: 'short' }, 'newPassword'],
    ['newPassword lacks a character class', { newPassword: 'no-uppercase-1' }, 'newPassword'],
    [
      'newPassword is over the byte limit',
      { newPassword: 'a'.repeat(PASSWORD_MAX_BYTES + 1) },
      'newPassword',
    ],
  ])('responds 400 VALIDATION_ERROR when %s', async (_case, override, field) => {
    const user = await createDeactivatedUser();
    const before = await storedAccount(user.id);

    const res = await reactivate({ ...validBody(user), ...override });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res).details).toEqual([{ field, message: expect.any(String) as string }]);
    expect(await storedAccount(user.id)).toEqual(before);
  });

  test('deactivate, login, reactivate: the account comes back for everyone', async () => {
    const [user, viewer] = await Promise.all([createUser(), createUser()]);
    await request(app)
      .post('/api/me/deactivate')
      .set(authHeader(user))
      .send({ currentPassword: TEST_PASSWORD });

    const loginRes = await login(user.email, TEST_PASSWORD);
    expect(loginRes.status).toBe(403);
    expect(errorOf(loginRes).code).toBe('ACCOUNT_DEACTIVATED');

    expect((await reactivate(validBody(user))).status).toBe(200);
    const profile = await request(app).get(`/api/users/${user.username}`).set(authHeader(viewer));
    expect(profile.status).toBe(200);
  });
});
