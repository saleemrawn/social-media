import { faker } from '@faker-js/faker';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createUser } from '../../../test/factories.js';
import { signAccessToken } from '../accessToken.js';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { passport } from '../passport.js';
import { errorHandler } from './errorHandler.js';
import { authUser, requireAuth } from './requireAuth.js';

function buildApp() {
  const app = express();
  app.use(passport.initialize());
  app.get('/private', requireAuth, (req, res) => {
    res.json(authUser(req));
  });
  app.get('/forgot-middleware', (req, res) => {
    res.json(authUser(req));
  });
  app.use(errorHandler);
  return app;
}

beforeAll(() => {
  faker.seed(2001);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('requireAuth', () => {
  test('lets a valid bearer token through and exposes the user', async () => {
    const user = await createUser();

    const res = await request(buildApp()).get('/private').set(authHeader(user));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarPath: null,
      isPrivate: false,
      email: user.email,
      emailVerifiedAt: user.emailVerifiedAt?.toISOString(),
      pendingEmail: null,
    });
  });

  test('lets an unverified user through (the verification gate is separate)', async () => {
    const user = await createUser({ emailVerifiedAt: null });

    const res = await request(buildApp()).get('/private').set(authHeader(user));

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: user.id, emailVerifiedAt: null });
  });

  test.each([
    ['no Authorization header', undefined],
    ['a non-Bearer scheme', 'Basic dXNlcjpwYXNz'],
    ['an empty bearer token', 'Bearer '],
    ['a malformed token', 'Bearer not.a.jwt'],
  ])('responds 401 UNAUTHORIZED with %s', async (_label, header) => {
    const req = request(buildApp()).get('/private');
    const res = await (header === undefined ? req : req.set('Authorization', header));

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });
    expect(res.headers['www-authenticate']).toBeUndefined();
  });

  test('responds 401 for an expired token', async () => {
    const user = await createUser();
    const token = jwt.sign({ sub: user.id }, config.jwtAccessSecret, {
      algorithm: 'HS256',
      expiresIn: -1,
    });

    const res = await request(buildApp()).get('/private').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(401);
  });

  test('responds 401 when the user no longer exists', async () => {
    const res = await request(buildApp())
      .get('/private')
      .set('Authorization', `Bearer ${signAccessToken(faker.string.uuid())}`);

    expect(res.status).toBe(401);
  });

  test('responds 401 for a deactivated user', async () => {
    const user = await createUser({ deactivatedAt: new Date() });

    const res = await request(buildApp()).get('/private').set(authHeader(user));

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
  });
});

describe('requireAuth when the database fails', () => {
  test('responds 500 instead of letting the request through', async () => {
    const user = await createUser();
    vi.spyOn(prisma.user, 'findFirst').mockRejectedValueOnce(new Error('connection lost'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const res = await request(buildApp()).get('/private').set(authHeader(user));

    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ error: { code: 'INTERNAL_ERROR' } });
  });
});

describe('authUser', () => {
  test('fails closed when a route forgot requireAuth', async () => {
    const res = await request(buildApp()).get('/forgot-middleware');

    expect(res.status).toBe(401);
  });
});
