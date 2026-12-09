import { faker } from '@faker-js/faker';
import type { ApiErrorBody, Paginated, UserSummary } from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import {
  createBlock,
  createFollow,
  createFollowRequest,
  createNotification,
  createUser,
} from '../../../test/factories.js';
import { createApp } from '../../app.js';
import { prisma } from '../../core/db.js';

const app = createApp();

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function pageOf(res: Response): Paginated<UserSummary> {
  return res.body as Paginated<UserSummary>;
}

function ids(res: Response): string[] {
  return pageOf(res).items.map((user) => user.id);
}

function block(viewer: { id: string }, username: string) {
  return request(app).post(`/api/users/${username}/block`).set(authHeader(viewer));
}

function unblock(viewer: { id: string }, username: string) {
  return request(app).delete(`/api/users/${username}/block`).set(authHeader(viewer));
}

function listBlocks(viewer: { id: string }, query: Record<string, string | number> = {}) {
  return request(app).get('/api/me/blocks').query(query).set(authHeader(viewer));
}

/** Distinct, increasing timestamps so ordering assertions don't depend on insert speed. */
function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60_000);
}

function blockExists(blockerId: string, blockedId: string): Promise<boolean> {
  return prisma.block.count({ where: { blockerId, blockedId } }).then((count) => count > 0);
}

beforeAll(() => {
  faker.seed(3009);
});

describe('authentication', () => {
  test.each([
    ['post', '/api/users/someone/block'],
    ['delete', '/api/users/someone/block'],
    ['get', '/api/me/blocks'],
  ] as const)('%s %s responds 401 without a token', async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
  });
});

describe('POST /api/users/:username/block', () => {
  test('blocks the user', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);

    const res = await block(viewer, target.username);

    expect(res.status).toBe(204);
    expect(await blockExists(viewer.id, target.id)).toBe(true);
  });

  test('is idempotent', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    await createBlock(viewer.id, target.id);

    const res = await block(viewer, target.username);

    expect(res.status).toBe(204);
    expect(await prisma.block.count()).toBe(1);
  });

  test('removes follows in both directions with their notifications', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    await Promise.all([
      createFollow(viewer.id, target.id),
      createFollow(target.id, viewer.id),
      createNotification(target.id, viewer.id),
      createNotification(viewer.id, target.id),
    ]);

    await block(viewer, target.username);

    expect(await prisma.follow.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });

  test('removes pending requests in both directions with their notifications', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    await Promise.all([
      createFollowRequest(viewer.id, target.id),
      createFollowRequest(target.id, viewer.id),
      createNotification(target.id, viewer.id, { type: 'FOLLOW_REQUEST' }),
      createNotification(viewer.id, target.id, { type: 'FOLLOW_REQUEST' }),
    ]);

    await block(viewer, target.username);

    expect(await prisma.followRequest.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });

  test('leaves follows with other users alone', async () => {
    const [viewer, target, other] = await Promise.all([createUser(), createUser(), createUser()]);
    await Promise.all([createFollow(viewer.id, other.id), createFollow(other.id, target.id)]);

    await block(viewer, target.username);

    expect(await prisma.follow.count()).toBe(2);
  });

  test('does not notify the blocked user', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);

    await block(viewer, target.username);

    expect(await prisma.notification.count()).toBe(0);
  });

  test('blocks a private account', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser({ isPrivate: true })]);

    const res = await block(viewer, target.username);

    expect(res.status).toBe(204);
  });

  test('responds 403 for yourself', async () => {
    const viewer = await createUser();

    const res = await block(viewer, viewer.username);

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe('FORBIDDEN');
    expect(await prisma.block.count()).toBe(0);
  });

  test('responds 404 for an unknown user', async () => {
    const viewer = await createUser();

    const res = await block(viewer, 'nobody_here');

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe('NOT_FOUND');
  });

  test('responds 404 for a deactivated user', async () => {
    const [viewer, target] = await Promise.all([
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);

    const res = await block(viewer, target.username);

    expect(res.status).toBe(404);
  });

  test('responds 404 when the user blocks the viewer, as for an unknown user', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    await createBlock(target.id, viewer.id);

    const res = await block(viewer, target.username);

    expect(res.status).toBe(404);
    expect(await blockExists(viewer.id, target.id)).toBe(false);
  });
});

describe('DELETE /api/users/:username/block', () => {
  test('unblocks the user', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    await createBlock(viewer.id, target.id);

    const res = await unblock(viewer, target.username);

    expect(res.status).toBe(204);
    expect(await blockExists(viewer.id, target.id)).toBe(false);
  });

  test('is idempotent', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);

    const res = await unblock(viewer, target.username);

    expect(res.status).toBe(204);
  });

  test('does not restore follows', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    await createFollow(viewer.id, target.id);
    await block(viewer, target.username);

    await unblock(viewer, target.username);

    expect(await prisma.follow.count()).toBe(0);
  });

  test('leaves the other user’s block in place', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    await Promise.all([createBlock(viewer.id, target.id), createBlock(target.id, viewer.id)]);

    await unblock(target, viewer.username);

    expect(await blockExists(viewer.id, target.id)).toBe(true);
  });

  test('responds 404 for an unknown user', async () => {
    const viewer = await createUser();

    const res = await unblock(viewer, 'nobody_here');

    expect(res.status).toBe(404);
  });
});

describe('GET /api/me/blocks', () => {
  test('lists the viewer’s blocked users, newest block first', async () => {
    const [viewer, first, second, other] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ isPrivate: true }),
      createUser(),
    ]);
    await Promise.all([
      createBlock(viewer.id, first.id, { createdAt: minutesAgo(2) }),
      createBlock(viewer.id, second.id, { createdAt: minutesAgo(1) }),
      createBlock(other.id, first.id),
    ]);

    const res = await listBlocks(viewer);

    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([second.id, first.id]);
    expect(pageOf(res).items[0]).toEqual({
      id: second.id,
      username: second.username,
      displayName: second.displayName,
      avatarUrl: null,
      isPrivate: true,
    });
    expect(pageOf(res).nextCursor).toBeNull();
  });

  test('leaves out deactivated users', async () => {
    const [viewer, active, deactivated] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    await Promise.all([createBlock(viewer.id, active.id), createBlock(viewer.id, deactivated.id)]);

    const res = await listBlocks(viewer);

    expect(ids(res)).toEqual([active.id]);
  });

  test('pages with a cursor', async () => {
    const viewer = await createUser();
    const users = await Promise.all([createUser(), createUser(), createUser()]);
    await Promise.all(
      users.map((user, index) =>
        createBlock(viewer.id, user.id, { createdAt: minutesAgo(users.length - index) }),
      ),
    );

    const first = await listBlocks(viewer, { limit: 2 });
    const second = await listBlocks(viewer, { limit: 2, cursor: pageOf(first).nextCursor ?? '' });

    expect([...ids(first), ...ids(second)]).toEqual(users.map((user) => user.id).reverse());
    expect(pageOf(second).nextCursor).toBeNull();
  });

  test('rejects an invalid cursor', async () => {
    const viewer = await createUser();

    const res = await listBlocks(viewer, { cursor: 'not-a-cursor' });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });
});
