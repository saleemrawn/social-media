import { createHash } from 'node:crypto';
import { faker } from '@faker-js/faker';
import type { ApiErrorBody, AuthResponse } from '@odin/shared';
import bcrypt from 'bcrypt';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { TEST_PASSWORD, createUser } from '../../../test/factories.js';
import { createApp } from '../../app.js';
import { verifyAccessToken } from '../../core/accessToken.js';
import { prisma } from '../../core/db.js';

const app = createApp();
const COOKIE_NAME = 'refresh_token';
const THIRTY_DAYS_IN_SECONDS = 30 * 24 * 60 * 60;
const INVALID_CREDENTIALS = 'Invalid username, email or password';

function authBody(res: Response): AuthResponse {
  return res.body as AuthResponse;
}

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function setCookies(res: Response): string[] {
  const header = res.headers['set-cookie'] as string[] | string | undefined;
  if (header === undefined) return [];
  return Array.isArray(header) ? header : [header];
}

function refreshCookieHeader(res: Response): string | undefined {
  return setCookies(res).find((cookie) => cookie.startsWith(`${COOKIE_NAME}=`));
}

/** The raw refresh token the response set, or undefined when it set none (or cleared it). */
function refreshTokenFrom(res: Response): string | undefined {
  const value = refreshCookieHeader(res)
    ?.split(';')[0]
    ?.slice(COOKIE_NAME.length + 1);
  return value ? decodeURIComponent(value) : undefined;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function postRefresh(token?: string) {
  const req = request(app).post('/api/auth/refresh');
  return token === undefined ? req : req.set('Cookie', `${COOKIE_NAME}=${token}`);
}

function login(identifier: string, password = TEST_PASSWORD) {
  return request(app).post('/api/auth/login').send({ identifier, password });
}

function registration(overrides: Record<string, unknown> = {}) {
  return {
    username: 'new_user',
    email: 'new.user@example.com',
    password: 'Correct horse battery 1',
    displayName: 'New User',
    ...overrides,
  };
}

function expectClearedCookie(res: Response): void {
  const cookie = refreshCookieHeader(res);
  expect(cookie).toBeDefined();
  expect(cookie).toMatch(/Expires=Thu, 01 Jan 1970/);
  expect(cookie).toMatch(/Path=\/api\/auth/);
}

beforeAll(() => {
  faker.seed(3001);
});

describe('POST /api/auth/register', () => {
  test('creates an unverified user and signs them in', async () => {
    const res = await request(app).post('/api/auth/register').send(registration());

    expect(res.status).toBe(201);
    expect(authBody(res).user).toEqual({
      id: expect.any(String) as string,
      username: 'new_user',
      displayName: 'New User',
      avatarUrl: null,
      isPrivate: false,
      email: 'new.user@example.com',
      emailVerified: false,
      pendingEmail: null,
    });
    expect(verifyAccessToken(authBody(res).accessToken)).toBe(authBody(res).user.id);
    expect(refreshTokenFrom(res)).toBeDefined();
  });

  test('sets the refresh cookie with the spec attributes', async () => {
    const res = await request(app).post('/api/auth/register').send(registration());
    const cookie = refreshCookieHeader(res) ?? '';

    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/auth(;|$)/);
    expect(cookie).toMatch(new RegExp(`Max-Age=${THIRTY_DAYS_IN_SECONDS}`));
    // Secure is only set in production.
    expect(cookie).not.toMatch(/Secure/);
  });

  test('stores normalised fields, a cost-12 bcrypt hash and only the refresh token hash', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(registration({ username: ' New_User ', email: ' New.User@Example.COM ' }));

    const user = await prisma.user.findUniqueOrThrow({ where: { username: 'new_user' } });
    expect(user.email).toBe('new.user@example.com');
    expect(user.emailVerifiedAt).toBeNull();
    expect(bcrypt.getRounds(user.passwordHash)).toBe(12);
    expect(await bcrypt.compare('Correct horse battery 1', user.passwordHash)).toBe(true);

    const token = refreshTokenFrom(res) ?? '';
    const stored = await prisma.refreshToken.findFirstOrThrow({ where: { userId: user.id } });
    expect(stored.tokenHash).toBe(sha256(token));
    expect(stored.tokenHash).not.toBe(token);
  });

  test('ignores fields the client may not set', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(registration({ isPrivate: true, emailVerifiedAt: new Date().toISOString() }));

    expect(res.status).toBe(201);
    expect(authBody(res).user).toMatchObject({ isPrivate: false, emailVerified: false });
  });

  test.each([
    ['username', { username: 'ab' }],
    ['username', { username: 'has space' }],
    ['username', { username: 'settings' }],
    ['email', { email: 'not-an-email' }],
    ['password', { password: 'short' }],
    ['password', { password: 'no-uppercase-1' }],
    ['password', { password: 'é'.repeat(37) }],
    ['displayName', { displayName: '   ' }],
    ['displayName', { displayName: 'x'.repeat(51) }],
    ['username', { username: 42 }],
  ])('rejects an invalid %s with 400 VALIDATION_ERROR', async (field, overrides) => {
    const res = await request(app).post('/api/auth/register').send(registration(overrides));

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res).details).toEqual([{ field, message: expect.any(String) as string }]);
    expect(await prisma.user.count()).toBe(0);
  });

  test('reports every missing field', async () => {
    const res = await request(app).post('/api/auth/register').send({});

    expect(res.status).toBe(400);
    const fields = (errorOf(res).details as { field: string }[]).map((d) => d.field);
    expect(fields).toEqual(['username', 'email', 'password', 'displayName']);
  });

  test('responds 409 CONFLICT when the username is taken, ignoring case', async () => {
    await createUser({ username: 'new_user' });

    const res = await request(app)
      .post('/api/auth/register')
      .send(registration({ username: 'NEW_USER' }));

    expect(res.status).toBe(409);
    expect(errorOf(res)).toMatchObject({
      code: 'CONFLICT',
      details: [{ field: 'username', message: 'That username is taken' }],
    });
  });

  test('responds 409 CONFLICT when the email is taken, ignoring case', async () => {
    await createUser({ email: 'new.user@example.com' });

    const res = await request(app)
      .post('/api/auth/register')
      .send(registration({ email: 'NEW.USER@example.com' }));

    expect(res.status).toBe(409);
    expect(errorOf(res).details).toEqual([
      { field: 'email', message: 'An account with that email already exists' },
    ]);
  });

  test('keeps a deactivated user’s username reserved', async () => {
    await createUser({ username: 'new_user', deactivatedAt: new Date() });

    const res = await request(app).post('/api/auth/register').send(registration());

    expect(res.status).toBe(409);
  });

  test('responds 409 (not 500) when two registrations race for the same username', async () => {
    const [first, second] = await Promise.all([
      request(app)
        .post('/api/auth/register')
        .send(registration({ email: 'a@example.com' })),
      request(app)
        .post('/api/auth/register')
        .send(registration({ email: 'b@example.com' })),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 409]);
  });
});

describe('POST /api/auth/login', () => {
  test('signs in with a username, ignoring case and whitespace', async () => {
    const user = await createUser({ username: 'alice' });

    const res = await login('  ALICE ');

    expect(res.status).toBe(200);
    expect(authBody(res).user).toMatchObject({
      id: user.id,
      username: 'alice',
      emailVerified: true,
    });
    expect(verifyAccessToken(authBody(res).accessToken)).toBe(user.id);
    expect(refreshTokenFrom(res)).toBeDefined();
  });

  test('signs in with an email, ignoring case', async () => {
    const user = await createUser({ email: 'alice@example.com' });

    const res = await login('Alice@Example.com');

    expect(res.status).toBe(200);
    expect(authBody(res).user.id).toBe(user.id);
  });

  test('starts a new refresh token family on every login', async () => {
    const user = await createUser();

    await login(user.username);
    await login(user.username);

    const tokens = await prisma.refreshToken.findMany({ where: { userId: user.id } });
    expect(tokens).toHaveLength(2);
    expect(tokens[0]?.familyId).not.toBe(tokens[1]?.familyId);
  });

  test('responds 401 with a generic message for a wrong password', async () => {
    const user = await createUser();

    const res = await login(user.username, 'wrong password');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: { code: 'UNAUTHORIZED', message: INVALID_CREDENTIALS } });
    expect(refreshCookieHeader(res)).toBeUndefined();
  });

  test('answers a failed login with the JSON envelope, not a Passport challenge', async () => {
    const user = await createUser();

    const res = await login(user.username, 'wrong password');

    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['www-authenticate']).toBeUndefined();
  });

  test('ignores credentials sent in the query string', async () => {
    const user = await createUser();

    const res = await request(app)
      .post('/api/auth/login')
      .query({ identifier: user.username, password: TEST_PASSWORD })
      .send({});

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
    expect(refreshCookieHeader(res)).toBeUndefined();
  });

  test('responds with the same 401 for an unknown account', async () => {
    const res = await login('nobody_here');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: { code: 'UNAUTHORIZED', message: INVALID_CREDENTIALS } });
  });

  test('responds 403 ACCOUNT_DEACTIVATED for a deactivated account with the right password', async () => {
    const user = await createUser({ deactivatedAt: new Date() });

    const res = await login(user.email);

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe('ACCOUNT_DEACTIVATED');
    expect(refreshCookieHeader(res)).toBeUndefined();
    expect(await prisma.refreshToken.count()).toBe(0);
  });

  test('responds the usual 401 for a deactivated account with a wrong password', async () => {
    const user = await createUser({ deactivatedAt: new Date() });

    const res = await login(user.email, 'wrong password');

    expect(res.status).toBe(401);
    expect(errorOf(res).message).toBe(INVALID_CREDENTIALS);
  });

  test('lets an unverified user sign in', async () => {
    const user = await createUser({ emailVerifiedAt: null });

    const res = await login(user.username);

    expect(res.status).toBe(200);
    expect(authBody(res).user.emailVerified).toBe(false);
  });

  test('rejects a missing identifier or password with 400', async () => {
    const res = await request(app).post('/api/auth/login').send({ identifier: '  ' });

    expect(res.status).toBe(400);
    const fields = (errorOf(res).details as { field: string }[]).map((d) => d.field);
    expect(fields).toEqual(['identifier', 'password']);
  });
});

describe('POST /api/auth/refresh', () => {
  async function signedIn() {
    const user = await createUser();
    const res = await login(user.username);
    return { user, token: refreshTokenFrom(res) ?? '' };
  }

  test('issues a new access token, the current user and a rotated cookie', async () => {
    const { user, token } = await signedIn();

    const res = await postRefresh(token);

    expect(res.status).toBe(200);
    expect(authBody(res).user).toMatchObject({ id: user.id, username: user.username });
    expect(verifyAccessToken(authBody(res).accessToken)).toBe(user.id);
    const rotated = refreshTokenFrom(res);
    expect(rotated).toBeDefined();
    expect(rotated).not.toBe(token);
  });

  test('revokes the presented token and links it to its replacement in the same family', async () => {
    const { token } = await signedIn();

    const res = await postRefresh(token);

    const old = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: sha256(token) },
    });
    const next = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: sha256(refreshTokenFrom(res) ?? '') },
    });
    expect(old.revokedAt).toBeInstanceOf(Date);
    expect(old.replacedById).toBe(next.id);
    expect(next.familyId).toBe(old.familyId);
    expect(next.revokedAt).toBeNull();
  });

  test('the rotated token keeps working', async () => {
    const { token } = await signedIn();

    const first = await postRefresh(token);
    const second = await postRefresh(refreshTokenFrom(first));

    expect(second.status).toBe(200);
  });

  test('detects reuse of a rotated token and revokes the whole family', async () => {
    const { user, token } = await signedIn();
    const rotated = refreshTokenFrom(await postRefresh(token));
    const otherSession = refreshTokenFrom(await login(user.username));

    const reuse = await postRefresh(token);

    expect(reuse.status).toBe(401);
    expectClearedCookie(reuse);
    expect((await postRefresh(rotated)).status).toBe(401);
    // A separate login is a separate family and survives.
    expect((await postRefresh(otherSession)).status).toBe(200);
  });

  test('lets only one of two concurrent refreshes with the same token win', async () => {
    const { token } = await signedIn();

    const results = await Promise.all([postRefresh(token), postRefresh(token)]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  test('responds 401 and clears the cookie when there is no cookie', async () => {
    const res = await postRefresh();

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
    expectClearedCookie(res);
  });

  test('responds 401 for an unknown token', async () => {
    const res = await postRefresh('definitely-not-a-real-token');

    expect(res.status).toBe(401);
  });

  test('responds 401 for an expired token', async () => {
    const { token } = await signedIn();
    await prisma.refreshToken.update({
      where: { tokenHash: sha256(token) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await postRefresh(token);

    expect(res.status).toBe(401);
  });

  test('responds 401 once the account is deactivated', async () => {
    const { user, token } = await signedIn();
    await prisma.user.update({ where: { id: user.id }, data: { deactivatedAt: new Date() } });

    const res = await postRefresh(token);

    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/logout', () => {
  test('revokes the current refresh token and clears the cookie', async () => {
    const user = await createUser();
    const token = refreshTokenFrom(await login(user.username)) ?? '';

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', `${COOKIE_NAME}=${token}`);

    expect(res.status).toBe(204);
    expectClearedCookie(res);
    const stored = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: sha256(token) },
    });
    expect(stored.revokedAt).toBeInstanceOf(Date);
    expect((await postRefresh(token)).status).toBe(401);
  });

  test('leaves the user’s other sessions alone', async () => {
    const user = await createUser();
    const first = refreshTokenFrom(await login(user.username)) ?? '';
    const second = refreshTokenFrom(await login(user.username)) ?? '';

    await request(app).post('/api/auth/logout').set('Cookie', `${COOKIE_NAME}=${first}`);

    expect((await postRefresh(second)).status).toBe(200);
  });

  test('succeeds without a cookie', async () => {
    const res = await request(app).post('/api/auth/logout');

    expect(res.status).toBe(204);
    expectClearedCookie(res);
  });
});
