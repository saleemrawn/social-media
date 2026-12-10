import { faker } from '@faker-js/faker';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createUser } from '../../../test/factories.js';
import { exhaust, expectRateLimited } from '../../../test/rateLimit.js';
import { createApp } from '../../app.js';
import { config } from '../../core/config.js';

// Spec section 10. Every request is counted, whatever its outcome, so failing bodies use up the
// budget as well as good ones. The limits come from config, so env overrides don't break this.
const app = createApp();
const { rateLimits } = config;
const WRONG_PASSWORD = 'not-the-password-1';

function post(path: string, body: object = {}) {
  return request(app).post(`/api/auth/${path}`).send(body);
}

beforeAll(() => {
  faker.seed(1916);
});

describe('POST /api/auth/login', () => {
  test('limits attempts per IP and identifier, ignoring case and whitespace', async () => {
    const send = (identifier: string) => post('login', { identifier, password: WRONG_PASSWORD });
    await exhaust(rateLimits.login.limit, () => send('alice'));

    expectRateLimited(await send('  ALICE '));
  });

  test('keeps a separate budget for another identifier', async () => {
    const send = (identifier: string) => post('login', { identifier, password: WRONG_PASSWORD });
    await exhaust(rateLimits.login.limit + 1, () => send('alice'));

    expect((await send('bob')).status).toBe(401);
  });
});

describe('POST /api/auth/reactivate', () => {
  const body = (email: string) => ({
    email,
    currentPassword: WRONG_PASSWORD,
    newPassword: 'a-brand-new-password-1',
  });

  test('limits attempts per IP and email', async () => {
    await exhaust(rateLimits.reactivate.limit, () => post('reactivate', body('a@example.com')));

    expectRateLimited(await post('reactivate', body('A@example.com')));
    expect((await post('reactivate', body('b@example.com'))).status).toBe(401);
  });
});

describe('POST /api/auth/register', () => {
  test('limits registrations per IP', async () => {
    await exhaust(rateLimits.register.limit, () => post('register'));

    expectRateLimited(await post('register'));
  });
});

describe('POST /api/auth/forgot-password', () => {
  const send = (email: string) => post('forgot-password', { email, username: 'someone' });

  test('limits requests per IP and email', async () => {
    await exhaust(rateLimits.forgotPasswordEmail.limit, () => send('a@example.com'));

    expectRateLimited(await send('a@example.com'));
    expect((await send('b@example.com')).status).toBe(200);
  });

  test('limits requests per IP across emails', async () => {
    await exhaust(rateLimits.forgotPasswordIp.limit, (index) => send(`user${index}@example.com`));

    expectRateLimited(await send('fresh@example.com'));
  });
});

describe.each([
  ['reset-password', rateLimits.resetPassword.limit],
  ['verify-email', rateLimits.verifyEmail.limit],
  ['refresh', rateLimits.refresh.limit],
])('POST /api/auth/%s', (path, limit) => {
  test('limits requests per IP', async () => {
    await exhaust(limit, () => post(path));

    expectRateLimited(await post(path));
  });
});

describe('POST /api/auth/logout', () => {
  test('has no limit of its own', async () => {
    const last = await exhaust(rateLimits.refresh.limit + 1, () => post('logout'));

    expect(last?.status).toBe(204);
  });
});

describe('PATCH /api/me/email', () => {
  const send = (user: { id: string }) =>
    request(app).patch('/api/me/email').set(authHeader(user)).send({});

  test('limits changes per user', async () => {
    const [user, other] = await Promise.all([createUser(), createUser()]);
    await exhaust(rateLimits.emailChange.limit, () => send(user));

    expectRateLimited(await send(user));
    expect((await send(other)).status).toBe(400);
  });
});

describe('POST /api/me/email/verification', () => {
  const send = (user: { id: string }) =>
    request(app).post('/api/me/email/verification').set(authHeader(user));

  test('limits resends per user', async () => {
    const [user, other] = await Promise.all([
      createUser({ emailVerifiedAt: null }),
      createUser({ emailVerifiedAt: null }),
    ]);
    await exhaust(rateLimits.emailResend.limit, () => send(user));

    expectRateLimited(await send(user));
    expect((await send(other)).status).not.toBe(429);
  });
});
