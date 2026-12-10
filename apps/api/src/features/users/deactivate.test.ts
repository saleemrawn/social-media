import { faker } from '@faker-js/faker';
import {
  type ApiErrorBody,
  type DeactivateRequest,
  type Paginated,
  type PostDTO,
} from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { TEST_PASSWORD, createFollow, createPost, createUser } from '../../../test/factories.js';
import {
  connectAs,
  disconnectClients,
  disconnection,
  startTestServer,
} from '../../../test/socket.js';
import { createApp } from '../../app.js';
import { prisma } from '../../core/db.js';
import { isUserConnected } from '../../core/realtime/index.js';

const app = createApp();

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function deactivate(
  user: { id: string },
  body: DeactivateRequest | Record<string, unknown> = { currentPassword: TEST_PASSWORD },
) {
  return request(app).post('/api/me/deactivate').set(authHeader(user)).send(body);
}

function storedDeactivatedAt(id: string): Promise<Date | null> {
  return prisma.user
    .findUniqueOrThrow({ where: { id }, select: { deactivatedAt: true } })
    .then((user) => user.deactivatedAt);
}

function liveRefreshTokenCount(userId: string): Promise<number> {
  return prisma.refreshToken.count({ where: { userId, revokedAt: null } });
}

beforeAll(() => {
  faker.seed(4017);
});

afterEach(() => {
  disconnectClients();
});

describe('POST /api/me/deactivate', () => {
  test('responds 401 without a token', async () => {
    const res = await request(app)
      .post('/api/me/deactivate')
      .send({ currentPassword: TEST_PASSWORD });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
  });

  test.each([
    ['missing', {}],
    ['empty', { currentPassword: '' }],
    ['not a string', { currentPassword: 123 }],
  ])('responds 400 when currentPassword is %s', async (_case, body) => {
    const user = await createUser();

    const res = await deactivate(user, body);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res).details).toEqual([
      { field: 'currentPassword', message: expect.any(String) as string },
    ]);
    expect(await storedDeactivatedAt(user.id)).toBeNull();
  });

  test('responds 400 on currentPassword when it is wrong, and changes nothing', async () => {
    const user = await createUser();

    const res = await deactivate(user, { currentPassword: 'not the password' });

    expect(res.status).toBe(400);
    expect(errorOf(res)).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Invalid request',
      details: [{ field: 'currentPassword', message: 'Current password is incorrect' }],
    });
    expect(await storedDeactivatedAt(user.id)).toBeNull();
  });

  test('deactivates the account and responds 204', async () => {
    const user = await createUser();

    const res = await deactivate(user);

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    expect(await storedDeactivatedAt(user.id)).toBeInstanceOf(Date);
  });

  test('revokes every refresh token, so no session can be refreshed', async () => {
    const user = await createUser();
    const login = await request(app)
      .post('/api/auth/login')
      .send({ identifier: user.username, password: TEST_PASSWORD });
    expect(await liveRefreshTokenCount(user.id)).toBe(1);

    await deactivate(user);

    expect(await liveRefreshTokenCount(user.id)).toBe(0);
    const refresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', login.headers['set-cookie'] as unknown as string[]);
    expect(refresh.status).toBe(401);
  });

  test('turns away the caller’s access token straight away', async () => {
    const user = await createUser();

    await deactivate(user);

    const res = await request(app).get('/api/me').set(authHeader(user));
    expect(res.status).toBe(401);
  });

  test('hides the user and their posts from everyone else', async () => {
    const [user, follower] = await Promise.all([createUser(), createUser()]);
    await createFollow(follower.id, user.id);
    await createPost(user.id);

    await deactivate(user);

    const profile = await request(app).get(`/api/users/${user.username}`).set(authHeader(follower));
    expect(profile.status).toBe(404);
    const feed = await request(app).get('/api/feed').set(authHeader(follower));
    expect((feed.body as Paginated<PostDTO>).items).toEqual([]);
  });

  test('keeps the username reserved', async () => {
    const user = await createUser({ username: 'gone_user' });
    await deactivate(user);

    const res = await request(app).post('/api/auth/register').send({
      username: 'gone_user',
      email: faker.internet.email().toLowerCase(),
      password: TEST_PASSWORD,
      displayName: faker.person.fullName(),
    });

    expect(res.status).toBe(409);
  });

  test('makes login respond 403 ACCOUNT_DEACTIVATED', async () => {
    const user = await createUser();
    await deactivate(user);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ identifier: user.email, password: TEST_PASSWORD });

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe('ACCOUNT_DEACTIVATED');
  });

  test('disconnects the user’s open sockets and leaves other users connected', async () => {
    const testServer = await startTestServer();
    try {
      const [user, other] = await Promise.all([createUser(), createUser()]);
      const userSocket = await connectAs(testServer.url, user);
      const otherSocket = await connectAs(testServer.url, other);
      const closed = disconnection(userSocket);

      const res = await request(testServer.server)
        .post('/api/me/deactivate')
        .set(authHeader(user))
        .send({ currentPassword: TEST_PASSWORD });

      expect(res.status).toBe(204);
      await expect(closed).resolves.toBe('io server disconnect');
      expect(otherSocket.connected).toBe(true);
      expect(isUserConnected(other.id)).toBe(true);
    } finally {
      disconnectClients();
      await testServer.close();
    }
  });
});
