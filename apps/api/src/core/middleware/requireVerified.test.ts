import { faker } from '@faker-js/faker';
import type { ApiErrorBody } from '@odin/shared';
import express from 'express';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createUser } from '../../../test/factories.js';
import { passport } from '../passport.js';
import { errorHandler } from './errorHandler.js';
import { requireAuth } from './requireAuth.js';
import { requireVerified } from './requireVerified.js';

function buildApp() {
  const app = express();
  app.use(passport.initialize());
  app.post('/gated', requireAuth, requireVerified, (_req, res) => {
    res.sendStatus(204);
  });
  app.post('/forgot-auth', requireVerified, (_req, res) => {
    res.sendStatus(204);
  });
  app.use(errorHandler);
  return app;
}

beforeAll(() => {
  faker.seed(2015);
});

describe('requireVerified', () => {
  test('lets a verified user through', async () => {
    const user = await createUser({ emailVerifiedAt: new Date() });

    const res = await request(buildApp()).post('/gated').set(authHeader(user));

    expect(res.status).toBe(204);
  });

  test('responds 403 EMAIL_NOT_VERIFIED for an unverified user', async () => {
    const user = await createUser({ emailVerifiedAt: null });

    const res = await request(buildApp()).post('/gated').set(authHeader(user));

    expect(res.status).toBe(403);
    expect((res.body as ApiErrorBody).error).toEqual({
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Verify your email to do that',
    });
  });

  test('fails closed with 401 when a route forgot requireAuth', async () => {
    const user = await createUser();

    const res = await request(buildApp()).post('/forgot-auth').set(authHeader(user));

    expect(res.status).toBe(401);
    expect((res.body as ApiErrorBody).error.code).toBe('UNAUTHORIZED');
  });
});
