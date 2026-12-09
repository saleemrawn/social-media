import { faker } from '@faker-js/faker';
import {
  NOTIFICATION_READ_IDS_MAX,
  type ApiErrorBody,
  type NotificationDTO,
  type NotificationType,
  type Paginated,
  type UnreadCountResponse,
} from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import {
  createFollow,
  createFollowRequest,
  createNotification,
  createPost,
  createReply,
  createUser,
} from '../../../test/factories.js';
import { createApp } from '../../app.js';
import { prisma } from '../../core/db.js';

const app = createApp();
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

type Viewer = { id: string };

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function pageOf(res: Response): Paginated<NotificationDTO> {
  return res.body as Paginated<NotificationDTO>;
}

function ids(res: Response): string[] {
  return pageOf(res).items.map((notification) => notification.id);
}

function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60_000);
}

function list(viewer: Viewer, query: Record<string, string | number> = {}) {
  return request(app).get('/api/notifications').query(query).set(authHeader(viewer));
}

async function unreadCount(viewer: Viewer): Promise<number> {
  const res = await request(app).get('/api/notifications/unread-count').set(authHeader(viewer));
  expect(res.status).toBe(200);
  return (res.body as UnreadCountResponse).count;
}

function markRead(viewer: Viewer, body: object = {}) {
  return request(app).post('/api/notifications/read').set(authHeader(viewer)).send(body);
}

/** The types of `recipientId`'s stored notifications, oldest first. */
async function storedTypes(recipientId: string): Promise<NotificationType[]> {
  const rows = await prisma.notification.findMany({
    where: { recipientId },
    orderBy: { createdAt: 'asc' },
    select: { type: true },
  });
  return rows.map((row) => row.type);
}

beforeAll(() => {
  faker.seed(3008);
});

describe('authentication', () => {
  test.each([
    ['get', '/api/notifications'],
    ['get', '/api/notifications/unread-count'],
    ['post', '/api/notifications/read'],
  ] as const)('%s %s responds 401 without a token', async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
  });
});

describe('notifications from follows', () => {
  test('following a public account sends FOLLOW, once', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    const follow = () =>
      request(app).post(`/api/users/${target.username}/follow`).set(authHeader(viewer));

    await follow();
    await follow();

    const res = await list(target);
    expect(pageOf(res).items).toHaveLength(1);
    expect(pageOf(res).items[0]).toMatchObject({ type: 'FOLLOW', actor: { id: viewer.id } });
  });

  test('requesting to follow a private account sends FOLLOW_REQUEST, once', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    const follow = () =>
      request(app).post(`/api/users/${target.username}/follow`).set(authHeader(viewer));

    await follow();
    await follow();

    expect(await storedTypes(target.id)).toEqual(['FOLLOW_REQUEST']);
  });

  test('an existing follow sends nothing new', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    await createFollow(viewer.id, target.id);

    await request(app).post(`/api/users/${target.username}/follow`).set(authHeader(viewer));

    expect(await storedTypes(target.id)).toEqual([]);
  });

  test('unfollowing removes the FOLLOW', async () => {
    const [viewer, target, other] = await Promise.all([createUser(), createUser(), createUser()]);
    await request(app).post(`/api/users/${target.username}/follow`).set(authHeader(viewer));
    await request(app).post(`/api/users/${target.username}/follow`).set(authHeader(other));

    await request(app).delete(`/api/users/${target.username}/follow`).set(authHeader(viewer));

    const rows = await prisma.notification.findMany({ where: { recipientId: target.id } });
    expect(rows.map((row) => row.actorId)).toEqual([other.id]);
  });

  test('cancelling a request removes the FOLLOW_REQUEST', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    await request(app).post(`/api/users/${target.username}/follow`).set(authHeader(viewer));

    await request(app).delete(`/api/users/${target.username}/follow`).set(authHeader(viewer));

    expect(await storedTypes(target.id)).toEqual([]);
  });

  test('a request settled by a follow after the account went public is replaced by FOLLOW', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    await createFollowRequest(viewer.id, target.id);
    await createNotification(target.id, viewer.id, { type: 'FOLLOW_REQUEST' });

    await request(app).post(`/api/users/${target.username}/follow`).set(authHeader(viewer));

    expect(await storedTypes(target.id)).toEqual(['FOLLOW']);
  });
});

describe('notifications from replies', () => {
  test('a reply sends REPLY to the parent’s author, with the reply as its post', async () => {
    const [author, replier] = await Promise.all([createUser(), createUser()]);
    const parent = await createPost(author.id);

    const created = await request(app)
      .post('/api/posts')
      .set(authHeader(replier))
      .send({ content: 'nice post', parentId: parent.id });

    const [notification] = pageOf(await list(author)).items;
    expect(notification).toMatchObject({
      type: 'REPLY',
      actor: { id: replier.id },
      post: { id: (created.body as { id: string }).id, content: 'nice post', parentId: parent.id },
      read: false,
    });
  });

  test('replying to your own post and posting top-level send nothing', async () => {
    const author = await createUser();
    const parent = await createPost(author.id);

    await request(app)
      .post('/api/posts')
      .set(authHeader(author))
      .send({ content: 'adding a thought', parentId: parent.id });
    await request(app).post('/api/posts').set(authHeader(author)).send({ content: 'top level' });

    expect(await storedTypes(author.id)).toEqual([]);
  });

  test('deleting a reply removes its REPLY', async () => {
    const [author, replier] = await Promise.all([createUser(), createUser()]);
    const parent = await createPost(author.id);
    const reply = await createReply(parent, replier.id);
    const kept = await createReply(parent, replier.id);
    await createNotification(author.id, replier.id, { type: 'REPLY', postId: reply.id });
    await createNotification(author.id, replier.id, { type: 'REPLY', postId: kept.id });

    await request(app).delete(`/api/posts/${reply.id}`).set(authHeader(replier));

    const rows = await prisma.notification.findMany({ where: { recipientId: author.id } });
    expect(rows.map((row) => row.postId)).toEqual([kept.id]);
  });
});

describe('GET /api/notifications', () => {
  test('lists the viewer’s notifications newest first, as NotificationDTOs', async () => {
    const [viewer, actor, stranger] = await Promise.all([createUser(), createUser(), createUser()]);
    const older = await createNotification(viewer.id, actor.id, {
      createdAt: minutesAgo(2),
      readAt: minutesAgo(1),
    });
    const newer = await createNotification(viewer.id, actor.id, { createdAt: minutesAgo(1) });
    await createNotification(stranger.id, actor.id);

    const res = await list(viewer);

    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([newer.id, older.id]);
    expect(pageOf(res).nextCursor).toBeNull();
    const item = pageOf(res).items[1];
    expect(item).toEqual({
      id: older.id,
      type: 'FOLLOW',
      actor: {
        id: actor.id,
        username: actor.username,
        displayName: actor.displayName,
        avatarUrl: null,
        isPrivate: false,
      },
      read: true,
      createdAt: older.createdAt.toISOString(),
    });
    expect(item).not.toHaveProperty('post');
  });

  test('pages with an opaque cursor', async () => {
    const [viewer, actor] = await Promise.all([createUser(), createUser()]);
    const created = [];
    for (let minutes = 1; minutes <= 3; minutes += 1) {
      created.push(
        await createNotification(viewer.id, actor.id, { createdAt: minutesAgo(minutes) }),
      );
    }

    const first = await list(viewer, { limit: 2 });
    const cursor = pageOf(first).nextCursor;
    const second = await list(viewer, { limit: 2, cursor: cursor ?? '' });

    expect(ids(first)).toEqual([created[0]?.id, created[1]?.id]);
    expect(cursor).toEqual(expect.any(String));
    expect(ids(second)).toEqual([created[2]?.id]);
    expect(pageOf(second).nextCursor).toBeNull();
  });

  test('rejects an invalid limit', async () => {
    const viewer = await createUser();

    const res = await list(viewer, { limit: 0 });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });

  test('leaves out notifications from deactivated actors', async () => {
    const [viewer, active, gone] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    const shown = await createNotification(viewer.id, active.id);
    await createNotification(viewer.id, gone.id);

    expect(ids(await list(viewer))).toEqual([shown.id]);
  });

  test('keeps a follow request from a private account', async () => {
    const [viewer, requester] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    const shown = await createNotification(viewer.id, requester.id, { type: 'FOLLOW_REQUEST' });

    expect(ids(await list(viewer))).toEqual([shown.id]);
  });

  test('leaves out a reply by a private account the viewer does not follow', async () => {
    const [viewer, hidden, followed] = await Promise.all([
      createUser(),
      createUser({ isPrivate: true }),
      createUser({ isPrivate: true }),
    ]);
    await createFollow(viewer.id, followed.id);
    const parent = await createPost(viewer.id);
    const [hiddenReply, shownReply] = await Promise.all([
      createReply(parent, hidden.id),
      createReply(parent, followed.id),
    ]);
    await createNotification(viewer.id, hidden.id, { type: 'REPLY', postId: hiddenReply.id });
    const shown = await createNotification(viewer.id, followed.id, {
      type: 'REPLY',
      postId: shownReply.id,
    });

    expect(ids(await list(viewer))).toEqual([shown.id]);
    expect(await unreadCount(viewer)).toBe(1);
  });

  test('keeps a FOLLOW_ACCEPTED from a private account', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    const shown = await createNotification(viewer.id, target.id, { type: 'FOLLOW_ACCEPTED' });

    expect(ids(await list(viewer))).toEqual([shown.id]);
  });

  test('leaves out notifications whose post was deleted', async () => {
    const [viewer, actor] = await Promise.all([createUser(), createUser()]);
    const parent = await createPost(viewer.id);
    const reply = await createReply(parent, actor.id, { deletedAt: new Date() });
    await createNotification(viewer.id, actor.id, { type: 'REPLY', postId: reply.id });

    expect(ids(await list(viewer))).toEqual([]);
  });
});

describe('GET /api/notifications/unread-count', () => {
  test('counts only unread notifications the viewer can see', async () => {
    const [viewer, actor, gone] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    await createNotification(viewer.id, actor.id);
    await createNotification(viewer.id, actor.id);
    await createNotification(viewer.id, actor.id, { readAt: new Date() });
    await createNotification(viewer.id, gone.id);
    await createNotification(actor.id, viewer.id);

    expect(await unreadCount(viewer)).toBe(2);
  });
});

describe('POST /api/notifications/read', () => {
  test('without ids marks every notification read', async () => {
    const [viewer, actor] = await Promise.all([createUser(), createUser()]);
    await createNotification(viewer.id, actor.id);
    await createNotification(viewer.id, actor.id);
    const theirs = await createNotification(actor.id, viewer.id);

    const res = await markRead(viewer);

    expect(res.status).toBe(204);
    expect(await unreadCount(viewer)).toBe(0);
    const untouched = await prisma.notification.findUniqueOrThrow({ where: { id: theirs.id } });
    expect(untouched.readAt).toBeNull();
  });

  test('with ids marks only those, ignoring ids that are not the viewer’s', async () => {
    const [viewer, actor] = await Promise.all([createUser(), createUser()]);
    const target = await createNotification(viewer.id, actor.id);
    const other = await createNotification(viewer.id, actor.id);
    const theirs = await createNotification(actor.id, viewer.id);

    const res = await markRead(viewer, { ids: [target.id, theirs.id, MISSING_ID] });

    expect(res.status).toBe(204);
    const rows = await prisma.notification.findMany({
      where: { id: { in: [target.id, other.id, theirs.id] } },
    });
    const readById = Object.fromEntries(rows.map((row) => [row.id, row.readAt !== null]));
    expect(readById).toEqual({ [target.id]: true, [other.id]: false, [theirs.id]: false });
  });

  test('keeps the first read time when repeated', async () => {
    const [viewer, actor] = await Promise.all([createUser(), createUser()]);
    const readAt = minutesAgo(5);
    const notification = await createNotification(viewer.id, actor.id, { readAt });

    const res = await markRead(viewer, { ids: [notification.id] });

    expect(res.status).toBe(204);
    const stored = await prisma.notification.findUniqueOrThrow({ where: { id: notification.id } });
    expect(stored.readAt).toEqual(readAt);
  });

  test.each([
    ['an empty list', { ids: [] }],
    ['a non-array', { ids: MISSING_ID }],
    ['a non-UUID id', { ids: ['not-a-uuid'] }],
    [
      `more than ${NOTIFICATION_READ_IDS_MAX} ids`,
      { ids: Array.from({ length: NOTIFICATION_READ_IDS_MAX + 1 }, () => faker.string.uuid()) },
    ],
  ])('rejects %s with 400', async (_label, body) => {
    const viewer = await createUser();

    const res = await markRead(viewer, body);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });
});
