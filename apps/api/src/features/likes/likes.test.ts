import { faker } from '@faker-js/faker';
import type { ApiErrorBody, LikeResponse, Paginated, PostDTO } from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import {
  createLike,
  createNotification,
  createPost,
  createReply,
  createUser,
} from '../../../test/factories.js';
import { createApp } from '../../app.js';
import { prisma } from '../../core/db.js';

const app = createApp();
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function likeOf(res: Response): LikeResponse {
  return res.body as LikeResponse;
}

function pageOf(res: Response): Paginated<PostDTO> {
  return res.body as Paginated<PostDTO>;
}

function ids(res: Response): string[] {
  return pageOf(res).items.map((post) => post.id);
}

/** Distinct, increasing timestamps so ordering assertions don't depend on insert speed. */
function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60_000);
}

function like(viewer: { id: string }, postId: string) {
  return request(app).post(`/api/posts/${postId}/like`).set(authHeader(viewer));
}

function unlike(viewer: { id: string }, postId: string) {
  return request(app).delete(`/api/posts/${postId}/like`).set(authHeader(viewer));
}

function listLikes(
  viewer: { id: string },
  username: string,
  query: Record<string, string | number> = {},
) {
  return request(app).get(`/api/users/${username}/likes`).query(query).set(authHeader(viewer));
}

function likeNotifications(postId: string) {
  return prisma.notification.findMany({ where: { type: 'LIKE', postId } });
}

beforeAll(() => {
  faker.seed(3009);
});

describe('authentication', () => {
  test.each([
    ['post', `/api/posts/${UNKNOWN_ID}/like`],
    ['delete', `/api/posts/${UNKNOWN_ID}/like`],
    ['get', '/api/users/someone/likes'],
  ] as const)('%s %s responds 401 without a token', async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
  });
});

describe('POST /api/posts/:id/like', () => {
  test('likes a visible post and reports the new state', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);

    const res = await like(viewer, post.id);

    expect(res.status).toBe(200);
    expect(likeOf(res)).toEqual({ likeCount: 1, likedByMe: true });
    expect(await prisma.like.count({ where: { userId: viewer.id, postId: post.id } })).toBe(1);
  });

  test('sends the author a LIKE notification for the post', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);

    await like(viewer, post.id);

    const notifications = await likeNotifications(post.id);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({ recipientId: author.id, actorId: viewer.id });
  });

  test('is idempotent: a repeat keeps one like and one notification', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    await like(viewer, post.id);

    const res = await like(viewer, post.id);

    expect(res.status).toBe(200);
    expect(likeOf(res)).toEqual({ likeCount: 1, likedByMe: true });
    expect(await likeNotifications(post.id)).toHaveLength(1);
  });

  test('lets authors like their own posts without notifying themselves', async () => {
    const author = await createUser();
    const post = await createPost(author.id);

    const res = await like(author, post.id);

    expect(likeOf(res)).toEqual({ likeCount: 1, likedByMe: true });
    expect(await likeNotifications(post.id)).toHaveLength(0);
  });

  test('counts only likes from users the viewer can see', async () => {
    const [viewer, author, fan, gone] = await Promise.all([
      createUser(),
      createUser(),
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    const post = await createPost(author.id);
    await Promise.all([createLike(fan.id, post.id), createLike(gone.id, post.id)]);

    const res = await like(viewer, post.id);

    expect(likeOf(res)).toEqual({ likeCount: 2, likedByMe: true });
  });

  test('counts likes from private users the viewer does not follow', async () => {
    const [viewer, author, privateFan] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ isPrivate: true }),
    ]);
    const post = await createPost(author.id);
    await createLike(privateFan.id, post.id);

    const res = await like(viewer, post.id);

    expect(likeOf(res)).toEqual({ likeCount: 2, likedByMe: true });
  });

  test('responds 404 for a private author’s post to a non-follower', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    const post = await createPost(author.id);

    const res = await like(viewer, post.id);

    expect(res.status).toBe(404);
    expect(await prisma.like.count()).toBe(0);
  });

  test('likes a private author’s post as a follower', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    await prisma.follow.create({ data: { followerId: viewer.id, followingId: author.id } });
    const post = await createPost(author.id);

    const res = await like(viewer, post.id);

    expect(res.status).toBe(200);
    expect(likeOf(res)).toEqual({ likeCount: 1, likedByMe: true });
  });

  test('likes replies too', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const reply = await createReply(await createPost(author.id), author.id);

    const res = await like(viewer, reply.id);

    expect(likeOf(res)).toEqual({ likeCount: 1, likedByMe: true });
  });

  test('responds 404 for an unknown post', async () => {
    const viewer = await createUser();

    const res = await like(viewer, UNKNOWN_ID);

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe('NOT_FOUND');
  });

  test('responds 404 for a deleted post, even one kept as a tombstone', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id, { deletedAt: new Date() });
    await createReply(post, author.id);

    const res = await like(viewer, post.id);

    expect(res.status).toBe(404);
    expect(await prisma.like.count()).toBe(0);
  });

  test('responds 404 for a post by a deactivated author', async () => {
    const [viewer, author] = await Promise.all([
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    const post = await createPost(author.id);

    const res = await like(viewer, post.id);

    expect(res.status).toBe(404);
    expect(await likeNotifications(post.id)).toHaveLength(0);
  });

  test('responds 400 for a malformed post id', async () => {
    const viewer = await createUser();

    const res = await like(viewer, 'not-a-uuid');

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });
});

describe('DELETE /api/posts/:id/like', () => {
  test('removes the like and its notification', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    await like(viewer, post.id);

    const res = await unlike(viewer, post.id);

    expect(res.status).toBe(200);
    expect(likeOf(res)).toEqual({ likeCount: 0, likedByMe: false });
    expect(await prisma.like.count()).toBe(0);
    expect(await likeNotifications(post.id)).toHaveLength(0);
  });

  test("leaves other users' likes and notifications alone", async () => {
    const [viewer, author, fan] = await Promise.all([createUser(), createUser(), createUser()]);
    const post = await createPost(author.id);
    await Promise.all([like(viewer, post.id), like(fan, post.id)]);
    const otherPost = await createPost(author.id);
    await like(viewer, otherPost.id);

    const res = await unlike(viewer, post.id);

    expect(likeOf(res)).toEqual({ likeCount: 1, likedByMe: false });
    const remaining = await prisma.notification.findMany({ where: { type: 'LIKE' } });
    expect(remaining.map((n) => [n.actorId, n.postId]).sort()).toEqual(
      [
        [fan.id, post.id],
        [viewer.id, otherPost.id],
      ].sort(),
    );
  });

  test('keeps notifications of other types on the same post', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    const reply = await createReply(post, viewer.id);
    await createNotification(author.id, viewer.id, { type: 'REPLY', postId: reply.id });
    await like(viewer, reply.id);

    await unlike(viewer, reply.id);

    expect(await prisma.notification.count({ where: { type: 'REPLY' } })).toBe(1);
  });

  test('is idempotent when the post is not liked', async () => {
    const [viewer, author, fan] = await Promise.all([createUser(), createUser(), createUser()]);
    const post = await createPost(author.id);
    await createLike(fan.id, post.id);

    const res = await unlike(viewer, post.id);

    expect(res.status).toBe(200);
    expect(likeOf(res)).toEqual({ likeCount: 1, likedByMe: false });
  });

  test('responds 404 for an unknown post', async () => {
    const viewer = await createUser();

    const res = await unlike(viewer, UNKNOWN_ID);

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe('NOT_FOUND');
  });

  test('responds 404 for a deleted post', async () => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id, { deletedAt: new Date() });

    const res = await unlike(viewer, post.id);

    expect(res.status).toBe(404);
  });

  test('responds 400 for a malformed post id', async () => {
    const viewer = await createUser();

    const res = await unlike(viewer, 'not-a-uuid');

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/users/:username/likes', () => {
  test('lists liked posts and replies, newest like first', async () => {
    const [viewer, fan, author] = await Promise.all([
      createUser(),
      createUser({ username: 'fan' }),
      createUser(),
    ]);
    const older = await createPost(author.id, { createdAt: minutesAgo(30) });
    const newer = await createPost(author.id, { createdAt: minutesAgo(20) });
    const reply = await createReply(newer, author.id, { createdAt: minutesAgo(10) });
    // Like order differs from post order: the list follows the like time.
    await createLike(fan.id, newer.id, { createdAt: minutesAgo(3) });
    await createLike(fan.id, older.id, { createdAt: minutesAgo(2) });
    await createLike(fan.id, reply.id, { createdAt: minutesAgo(1) });

    const res = await listLikes(viewer, 'fan');

    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([reply.id, older.id, newer.id]);
    expect(pageOf(res).nextCursor).toBeNull();
    expect(pageOf(res).items[0]?.parentId).toBe(newer.id);
  });

  test('pages through likes that share a timestamp without gaps or repeats', async () => {
    const [viewer, fan, author] = await Promise.all([
      createUser(),
      createUser({ username: 'fan' }),
      createUser(),
    ]);
    const posts = await Promise.all([1, 2, 3, 4, 5].map(() => createPost(author.id)));
    const sameTime = minutesAgo(5);
    await Promise.all(posts.map((post) => createLike(fan.id, post.id, { createdAt: sameTime })));

    const first = await listLikes(viewer, 'fan', { limit: 2 });
    const second = await listLikes(viewer, 'fan', {
      limit: 2,
      cursor: pageOf(first).nextCursor ?? '',
    });
    const third = await listLikes(viewer, 'fan', {
      limit: 2,
      cursor: pageOf(second).nextCursor ?? '',
    });

    const seen = [...ids(first), ...ids(second), ...ids(third)];
    expect(seen).toHaveLength(5);
    expect(new Set(seen)).toEqual(new Set(posts.map((post) => post.id)));
    expect(pageOf(third).nextCursor).toBeNull();
  });

  test('leaves out deleted posts and posts by deactivated authors', async () => {
    const [viewer, fan, author, gone] = await Promise.all([
      createUser(),
      createUser({ username: 'fan' }),
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    const [live, deleted, hidden] = await Promise.all([
      createPost(author.id),
      createPost(author.id, { deletedAt: new Date() }),
      createPost(gone.id),
    ]);
    await Promise.all([live, deleted, hidden].map((post) => createLike(fan.id, post.id)));

    const res = await listLikes(viewer, 'fan');

    expect(ids(res)).toEqual([live.id]);
  });

  test('leaves out posts by private authors the viewer does not follow', async () => {
    const [viewer, fan, author, followedAuthor] = await Promise.all([
      createUser(),
      createUser({ username: 'fan' }),
      createUser({ isPrivate: true }),
      createUser({ isPrivate: true }),
    ]);
    await prisma.follow.create({ data: { followerId: viewer.id, followingId: followedAuthor.id } });
    const [hidden, shown] = await Promise.all([
      createPost(author.id),
      createPost(followedAuthor.id),
    ]);
    await Promise.all([hidden, shown].map((post) => createLike(fan.id, post.id)));

    const res = await listLikes(viewer, 'fan');

    expect(ids(res)).toEqual([shown.id]);
  });

  test('responds 403 for a private user’s likes to a non-follower', async () => {
    const viewer = await createUser();
    await createUser({ username: 'secret', isPrivate: true });

    const res = await listLikes(viewer, 'secret');

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe('FORBIDDEN');
  });

  test('lists a private user’s likes to the user themselves', async () => {
    const [user, author] = await Promise.all([
      createUser({ username: 'secret', isPrivate: true }),
      createUser(),
    ]);
    const post = await createPost(author.id);
    await createLike(user.id, post.id);

    const res = await listLikes(user, 'secret');

    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([post.id]);
  });

  test("describes each post from the viewer's side, not the profile owner's", async () => {
    const [viewer, fan, author] = await Promise.all([
      createUser(),
      createUser({ username: 'fan' }),
      createUser(),
    ]);
    const post = await createPost(author.id);
    await createLike(fan.id, post.id);

    const res = await listLikes(viewer, 'fan');

    expect(pageOf(res).items[0]).toMatchObject({ likeCount: 1, likedByMe: false });
  });

  test('responds 404 for an unknown user', async () => {
    const viewer = await createUser();

    const res = await listLikes(viewer, 'nobody');

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe('NOT_FOUND');
  });

  test('responds 404 for a deactivated user', async () => {
    const viewer = await createUser();
    await createUser({ username: 'gone', deactivatedAt: new Date() });

    const res = await listLikes(viewer, 'gone');

    expect(res.status).toBe(404);
  });

  test('responds 400 for a bad cursor', async () => {
    const viewer = await createUser({ username: 'viewer' });

    const res = await listLikes(viewer, 'viewer', { cursor: 'garbage' });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });
});
