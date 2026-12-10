import { faker } from '@faker-js/faker';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { config } from '../src/core/config.js';
import { authHeader } from './auth.js';
import { createUser } from './factories.js';
import { exhaust, expectRateLimited } from './rateLimit.js';

// The global "user or IP" limit (spec section 10) covers every /api request but /health.
const app = createApp();
const { limit } = config.rateLimits.global;

function getMe(user?: { id: string }) {
  const req = request(app).get('/api/me');
  return user ? req.set(authHeader(user)) : req;
}

beforeAll(() => {
  faker.seed(1789);
});

describe('global rate limit', () => {
  test('limits a signed-in user across every route', async () => {
    const user = await createUser();
    await exhaust(limit, (index) =>
      index % 2 === 0 ? getMe(user) : request(app).get('/api/feed').set(authHeader(user)),
    );

    expectRateLimited(await getMe(user));
  });

  test('keys a signed-in user by account, not by IP', async () => {
    const [user, other] = await Promise.all([createUser(), createUser()]);
    await exhaust(limit + 1, () => getMe(user));

    expect((await getMe(other)).status).toBe(200);
    expect((await getMe()).status).toBe(401);
  });

  test('keys anonymous requests by IP, unknown routes included', async () => {
    await exhaust(limit, (index) =>
      index % 2 === 0 ? getMe() : request(app).get('/api/no-such-route'),
    );

    expectRateLimited(await getMe());
  });

  test('ignores X-Forwarded-For unless TRUST_PROXY is set', async () => {
    await exhaust(limit, (index) => getMe().set('X-Forwarded-For', `203.0.113.${index % 250}`));

    expectRateLimited(await getMe().set('X-Forwarded-For', '198.51.100.1'));
  });

  test('never limits /health', async () => {
    const last = await exhaust(limit + 1, () => request(app).get('/api/health'));

    expect(last?.status).toBe(200);
  });
});
