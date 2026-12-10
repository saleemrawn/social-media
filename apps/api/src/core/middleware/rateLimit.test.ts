import { faker } from '@faker-js/faker';
import type { ApiErrorBody } from '@odin/shared';
import express, { type Request } from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { exhaust, expectRateLimited } from '../../../test/rateLimit.js';
import { ACCESS_TOKEN_ALGORITHM, signAccessToken } from '../accessToken.js';
import { config } from '../config.js';
import { errorHandler } from './errorHandler.js';
import {
  createRateLimiter,
  ipAndBodyKey,
  ipKey,
  resetRateLimits,
  userKey,
  userOrIpKey,
} from './rateLimit.js';

/** A request with just the parts the key functions read. */
function fakeRequest(parts: {
  ip?: string;
  body?: unknown;
  user?: { id: string };
  authorization?: string;
}): Request {
  return {
    ip: parts.ip,
    body: parts.body,
    user: parts.user,
    headers: parts.authorization === undefined ? {} : { authorization: parts.authorization },
  } as unknown as Request;
}

// The `login` scope: 5 requests per 15 minutes by default.
const LIMIT = config.rateLimits.login.limit;
const limiter = createRateLimiter('login', ipKey);

function buildApp() {
  const app = express();
  app.post('/limited', limiter, (_req, res) => {
    res.sendStatus(204);
  });
  app.use(errorHandler);
  return app;
}

beforeAll(() => {
  faker.seed(1610);
});

describe('createRateLimiter', () => {
  test('lets requests through up to the limit', async () => {
    const app = buildApp();

    const last = await exhaust(LIMIT, () => request(app).post('/limited'));

    expect(last?.status).toBe(204);
  });

  test('answers the next request with 429 RATE_LIMITED, Retry-After and RateLimit headers', async () => {
    const app = buildApp();
    await exhaust(LIMIT, () => request(app).post('/limited'));

    const res = await request(app).post('/limited');

    expectRateLimited(res);
    expect((res.body as ApiErrorBody).error).toEqual({
      code: 'RATE_LIMITED',
      message: 'Too many requests, try again later',
    });
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(
      config.rateLimits.login.windowMs / 1000,
    );
    expect(res.headers.ratelimit).toContain('"login"');
  });

  test('resetRateLimits forgets every count', async () => {
    const app = buildApp();
    await exhaust(LIMIT + 1, () => request(app).post('/limited'));

    await resetRateLimits();
    const res = await request(app).post('/limited');

    expect(res.status).toBe(204);
  });
});

describe('ipKey', () => {
  test('maps an IPv4-mapped IPv6 address to the plain IPv4 key', () => {
    expect(ipKey(fakeRequest({ ip: '::ffff:203.0.113.7' }))).toBe(
      ipKey(fakeRequest({ ip: '203.0.113.7' })),
    );
  });

  test('groups an IPv6 /56 subnet under one key', () => {
    expect(ipKey(fakeRequest({ ip: '2001:db8:0:1::1' }))).toBe(
      ipKey(fakeRequest({ ip: '2001:db8:0:2::ffff' })),
    );
    expect(ipKey(fakeRequest({ ip: '2001:db8:0:1::1' }))).not.toBe(
      ipKey(fakeRequest({ ip: '2001:db8:1:1::1' })),
    );
  });

  test('still gives a key when Express has no IP', () => {
    expect(typeof ipKey(fakeRequest({}))).toBe('string');
  });
});

describe('ipAndBodyKey', () => {
  const byEmail = ipAndBodyKey('email');
  const ip = '198.51.100.4';

  test('ignores case and surrounding whitespace in the field', () => {
    expect(byEmail(fakeRequest({ ip, body: { email: '  Alice@Example.com ' } }))).toBe(
      byEmail(fakeRequest({ ip, body: { email: 'alice@example.com' } })),
    );
  });

  test('separates different values and different IPs', () => {
    const base = byEmail(fakeRequest({ ip, body: { email: 'a@example.com' } }));

    expect(byEmail(fakeRequest({ ip, body: { email: 'b@example.com' } }))).not.toBe(base);
    expect(byEmail(fakeRequest({ ip: '198.51.100.5', body: { email: 'a@example.com' } }))).not.toBe(
      base,
    );
  });

  test.each([
    ['no body', undefined],
    ['a non-object body', 'text'],
    ['a missing field', {}],
    ['a non-string field', { email: ['a@example.com'] }],
  ])('treats %s as an empty value', (_label, body) => {
    expect(byEmail(fakeRequest({ ip, body }))).toBe(
      byEmail(fakeRequest({ ip, body: { email: '' } })),
    );
  });
});

describe('userKey', () => {
  test('uses the signed-in user', () => {
    const id = faker.string.uuid();

    expect(userKey(fakeRequest({ ip: '192.0.2.1', user: { id } }))).toBe(`user:${id}`);
  });

  test('falls back to the IP without a user', () => {
    expect(userKey(fakeRequest({ ip: '192.0.2.1' }))).toBe('ip:192.0.2.1');
  });
});

describe('userOrIpKey', () => {
  const ip = '192.0.2.10';

  test('uses the user of a valid Bearer access token', () => {
    const id = faker.string.uuid();

    expect(userOrIpKey(fakeRequest({ ip, authorization: `Bearer ${signAccessToken(id)}` }))).toBe(
      `user:${id}`,
    );
  });

  test.each([
    ['no Authorization header', undefined],
    ['a non-Bearer scheme', 'Basic abc'],
    ['a malformed token', 'Bearer not-a-jwt'],
    [
      'a forged token',
      `Bearer ${jwt.sign({}, 'y'.repeat(32), { algorithm: ACCESS_TOKEN_ALGORITHM, subject: '00000000-0000-4000-8000-000000000000' })}`,
    ],
    [
      'an expired token',
      `Bearer ${jwt.sign({}, config.jwtAccessSecret, { algorithm: ACCESS_TOKEN_ALGORITHM, subject: '00000000-0000-4000-8000-000000000000', expiresIn: -10 })}`,
    ],
  ])('falls back to the IP for %s', (_label, authorization) => {
    expect(userOrIpKey(fakeRequest({ ip, authorization }))).toBe(`ip:${ip}`);
  });
});
