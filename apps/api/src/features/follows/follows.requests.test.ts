import { faker } from '@faker-js/faker';
import type { ApiErrorBody, Paginated, UserSummary } from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import {
  createFollowRequest,
  createNotification,
  createPost,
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

function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60_000);
}

function listRequests(viewer: { id: string }, query: Record<string, string | number> = {}) {
  return request(app).get('/api/me/follow-requests').query(query).set(authHeader(viewer));
}

function accept(viewer: { id: string }, requesterId: string) {
  return request(app).post(`/api/me/follow-requests/${requesterId}/accept`).set(authHeader(viewer));
}

function reject(viewer: { id: string }, requesterId: string) {
  return request(app).delete(`/api/me/follow-requests/${requesterId}`).set(authHeader(viewer));
}

function followExists(followerId: string, followingId: string): Promise<boolean> {
  return prisma.follow.count({ where: { followerId, followingId } }).then((count) => count > 0);
}

function requestExists(requesterId: string, targetId: string): Promise<boolean> {
  return prisma.followRequest
    .count({ where: { requesterId, targetId } })
    .then((count) => count > 0);
}

/** A pending request from `requester` to `target`, with the notification it sent. */
async function pendingRequest(requesterId: string, targetId: string, readAt: Date | null = null) {
  await createFollowRequest(requesterId, targetId);
  return createNotification(targetId, requesterId, { type: 'FOLLOW_REQUEST', readAt });
}

beforeAll(() => {
  faker.seed(3011);
});

describe('authentication', () => {
  const someId = faker.string.uuid();

  test.each([
    ['get', '/api/me/follow-requests'],
    ['post', `/api/me/follow-requests/${someId}/accept`],
    ['delete', `/api/me/follow-requests/${someId}`],
  ] as const)('%s %s responds 401 without a token', async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
  });
});

describe('GET /api/me/follow-requests', () => {
  test('lists incoming requests, newest first, as UserSummaries', async () => {
    const [viewer, early, late] = await Promise.all([
      createUser({ isPrivate: true }),
      createUser(),
      createUser({ username: 'late_asker' }),
    ]);
    await prisma.followRequest.create({
      data: { requesterId: early.id, targetId: viewer.id, createdAt: minutesAgo(5) },
    });
    await prisma.followRequest.create({
      data: { requesterId: late.id, targetId: viewer.id, createdAt: minutesAgo(1) },
    });

    const res = await listRequests(viewer);

    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([late.id, early.id]);
    expect(pageOf(res).items[0]).toEqual({
      id: late.id,
      username: 'late_asker',
      displayName: late.displayName,
      avatarUrl: null,
      isPrivate: false,
    });
    expect(pageOf(res).nextCursor).toBeNull();
  });

  test('lists only requests sent to the viewer', async () => {
    const [viewer, other, requester] = await Promise.all([
      createUser({ isPrivate: true }),
      createUser({ isPrivate: true }),
      createUser(),
    ]);
    await createFollowRequest(requester.id, other.id);
    await createFollowRequest(viewer.id, other.id);

    const res = await listRequests(viewer);

    expect(ids(res)).toEqual([]);
  });

  test('includes private requesters and leaves out deactivated ones', async () => {
    const [viewer, hidden, gone] = await Promise.all([
      createUser({ isPrivate: true }),
      createUser({ isPrivate: true }),
      createUser({ deactivatedAt: new Date() }),
    ]);
    await Promise.all([
      createFollowRequest(hidden.id, viewer.id),
      createFollowRequest(gone.id, viewer.id),
    ]);

    const res = await listRequests(viewer);

    expect(ids(res)).toEqual([hidden.id]);
  });

  test('pages through createdAt ties without skipping anyone', async () => {
    const viewer = await createUser({ isPrivate: true });
    const requesters = await Promise.all(Array.from({ length: 5 }, () => createUser()));
    const createdAt = minutesAgo(1);
    await prisma.followRequest.createMany({
      data: requesters.map((requester) => ({
        requesterId: requester.id,
        targetId: viewer.id,
        createdAt,
      })),
    });
    const expected = requesters
      .map((requester) => requester.id)
      .sort()
      .reverse();

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res: Response = await listRequests(viewer, { limit: 2, ...(cursor ? { cursor } : {}) });
      seen.push(...ids(res));
      cursor = pageOf(res).nextCursor;
    } while (cursor);

    expect(seen).toEqual(expected);
  });

  test('rejects an invalid cursor', async () => {
    const viewer = await createUser();

    const res = await listRequests(viewer, { cursor: 'not-a-cursor' });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/me/follow-requests/:userId/accept', () => {
  test('turns the request into a follow', async () => {
    const [viewer, requester] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    await pendingRequest(requester.id, viewer.id);

    const res = await accept(viewer, requester.id);

    expect(res.status).toBe(204);
    expect(await followExists(requester.id, viewer.id)).toBe(true);
    expect(await requestExists(requester.id, viewer.id)).toBe(false);
  });

  test('turns the FOLLOW_REQUEST notification into a FOLLOW in place', async () => {
    const [viewer, requester] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    const readAt = minutesAgo(2);
    const original = await pendingRequest(requester.id, viewer.id, readAt);

    await accept(viewer, requester.id);

    const received = await prisma.notification.findMany({ where: { recipientId: viewer.id } });
    expect(received).toEqual([{ ...original, type: 'FOLLOW' }]);
  });

  test('sends FOLLOW_ACCEPTED to the requester', async () => {
    const [viewer, requester] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    await pendingRequest(requester.id, viewer.id);

    await accept(viewer, requester.id);

    const sent = await prisma.notification.findMany({ where: { recipientId: requester.id } });
    expect(sent).toMatchObject([{ type: 'FOLLOW_ACCEPTED', actorId: viewer.id, postId: null }]);
  });

  test('lets the requester read the account’s posts', async () => {
    const [viewer, requester] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    const post = await createPost(viewer.id);
    await pendingRequest(requester.id, viewer.id);
    const before = await request(app)
      .get(`/api/users/${viewer.username}/posts`)
      .set(authHeader(requester));

    await accept(viewer, requester.id);

    const after = await request(app)
      .get(`/api/users/${viewer.username}/posts`)
      .set(authHeader(requester));
    expect(before.status).toBe(403);
    expect(after.status).toBe(200);
    expect((after.body as Paginated<{ id: string }>).items.map((item) => item.id)).toEqual([
      post.id,
    ]);
  });

  test('responds 404 when repeated, without a second notification', async () => {
    const [viewer, requester] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    await pendingRequest(requester.id, viewer.id);
    await accept(viewer, requester.id);

    const again = await accept(viewer, requester.id);

    expect(again.status).toBe(404);
    expect(errorOf(again).code).toBe('NOT_FOUND');
    expect(await prisma.notification.count({ where: { type: 'FOLLOW_ACCEPTED' } })).toBe(1);
    expect(await prisma.follow.count()).toBe(1);
  });

  test('responds 404 without a pending request', async () => {
    const [viewer, other] = await Promise.all([createUser({ isPrivate: true }), createUser()]);

    const res = await accept(viewer, other.id);

    expect(res.status).toBe(404);
    expect(await prisma.follow.count()).toBe(0);
  });

  test('responds 404 for a request the viewer sent, not received', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    await createFollowRequest(viewer.id, target.id);

    const res = await accept(viewer, target.id);

    expect(res.status).toBe(404);
    expect(await requestExists(viewer.id, target.id)).toBe(true);
  });

  test('responds 404 for a deactivated requester and keeps the request', async () => {
    const [viewer, gone] = await Promise.all([
      createUser({ isPrivate: true }),
      createUser({ deactivatedAt: new Date() }),
    ]);
    await createFollowRequest(gone.id, viewer.id);

    const res = await accept(viewer, gone.id);

    expect(res.status).toBe(404);
    expect(await requestExists(gone.id, viewer.id)).toBe(true);
    expect(await followExists(gone.id, viewer.id)).toBe(false);
  });

  test('rejects a user id that is not a UUID', async () => {
    const viewer = await createUser();

    const res = await accept(viewer, 'not-a-uuid');

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });
});

describe('DELETE /api/me/follow-requests/:userId', () => {
  test('removes the request and its notification, silently', async () => {
    const [viewer, requester] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    await pendingRequest(requester.id, viewer.id);

    const res = await reject(viewer, requester.id);

    expect(res.status).toBe(204);
    expect(await requestExists(requester.id, viewer.id)).toBe(false);
    expect(await followExists(requester.id, viewer.id)).toBe(false);
    expect(await prisma.notification.count()).toBe(0);
  });

  test('is idempotent', async () => {
    const [viewer, requester] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    await pendingRequest(requester.id, viewer.id);
    await reject(viewer, requester.id);

    const again = await reject(viewer, requester.id);

    expect(again.status).toBe(204);
  });

  test('leaves other requests alone', async () => {
    const [viewer, requester, other] = await Promise.all([
      createUser({ isPrivate: true }),
      createUser(),
      createUser(),
    ]);
    await Promise.all([
      pendingRequest(requester.id, viewer.id),
      pendingRequest(other.id, viewer.id),
    ]);

    await reject(viewer, requester.id);

    expect(await requestExists(other.id, viewer.id)).toBe(true);
    expect(await prisma.notification.count({ where: { actorId: other.id } })).toBe(1);
  });

  test('rejects a user id that is not a UUID', async () => {
    const viewer = await createUser();

    const res = await reject(viewer, 'not-a-uuid');

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });
});
