import { faker } from '@faker-js/faker';
import {
  PAGE_LIMIT_DEFAULT,
  PAGE_LIMIT_MAX,
  type ApiErrorBody,
  type Paginated,
  type PostDTO,
} from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createFollow, createPost, createReply, createUser } from '../../../test/factories.js';
import { createApp } from '../../app.js';
import { prisma } from '../../core/db.js';

const app = createApp();

function pageOf(res: Response): Paginated<PostDTO> {
  return res.body as Paginated<PostDTO>;
}

function ids(res: Response): string[] {
  return pageOf(res).items.map((post) => post.id);
}

function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60_000);
}

function getFeed(user: { id: string }, query: Record<string, string | number> = {}) {
  return request(app).get('/api/feed').query(query).set(authHeader(user));
}

/** Creates `count` posts by `authorId`, one minute apart, newest first in the returned list. */
async function createTimeline(authorId: string, count: number): Promise<string[]> {
  const posts = await prisma.post.createManyAndReturn({
    data: Array.from({ length: count }, (_, index) => ({
      authorId,
      content: faker.lorem.sentence(),
      createdAt: minutesAgo(index + 1),
    })),
    select: { id: true },
  });
  return posts.map((post) => post.id);
}

beforeAll(() => {
  faker.seed(3004);
});

describe('GET /api/feed', () => {
  test('responds 401 without a token', async () => {
    const res = await request(app).get('/api/feed');

    expect(res.status).toBe(401);
  });

  test('shows the viewer’s own posts and posts by followed users, newest first', async () => {
    const [viewer, followed, stranger] = await Promise.all([
      createUser(),
      createUser(),
      createUser(),
    ]);
    await createFollow(viewer.id, followed.id);
    const own = await createPost(viewer.id, { createdAt: minutesAgo(3) });
    const theirs = await createPost(followed.id, { createdAt: minutesAgo(1) });
    await createPost(stranger.id, { createdAt: minutesAgo(2) });

    const res = await getFeed(viewer);

    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([theirs.id, own.id]);
    expect(pageOf(res).nextCursor).toBeNull();
  });

  test('ignores a follow in the other direction', async () => {
    const [viewer, follower] = await Promise.all([createUser(), createUser()]);
    await createFollow(follower.id, viewer.id);
    await createPost(follower.id);

    const res = await getFeed(viewer);

    expect(ids(res)).toEqual([]);
  });

  test('leaves out replies, deleted posts and deactivated authors', async () => {
    const [viewer, followed, gone] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    await Promise.all([createFollow(viewer.id, followed.id), createFollow(viewer.id, gone.id)]);
    const kept = await createPost(followed.id);
    await createReply(kept, followed.id);
    const tombstone = await createPost(followed.id, { deletedAt: new Date() });
    await createReply(tombstone, viewer.id);
    await createPost(gone.id);

    const res = await getFeed(viewer);

    expect(ids(res)).toEqual([kept.id]);
  });

  test('includes posts by a followed private account', async () => {
    const [viewer, followed] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    await createFollow(viewer.id, followed.id);
    const post = await createPost(followed.id);

    const res = await getFeed(viewer);

    expect(ids(res)).toEqual([post.id]);
  });

  test('returns full PostDTOs from the viewer’s point of view', async () => {
    const [viewer, followed] = await Promise.all([createUser(), createUser()]);
    await createFollow(viewer.id, followed.id);
    const post = await createPost(followed.id);
    await prisma.like.create({ data: { userId: viewer.id, postId: post.id } });

    const res = await getFeed(viewer);

    expect(pageOf(res).items[0]).toMatchObject({
      id: post.id,
      author: { id: followed.id, username: followed.username },
      likeCount: 1,
      likedByMe: true,
      deleted: false,
    });
  });

  test('pages with the default limit and a cursor', async () => {
    const viewer = await createUser();
    const timeline = await createTimeline(viewer.id, PAGE_LIMIT_DEFAULT + 5);

    const first = await getFeed(viewer);
    const second = await getFeed(viewer, { cursor: pageOf(first).nextCursor ?? '' });

    expect(ids(first)).toEqual(timeline.slice(0, PAGE_LIMIT_DEFAULT));
    expect(ids(second)).toEqual(timeline.slice(PAGE_LIMIT_DEFAULT));
    expect(pageOf(second).nextCursor).toBeNull();
  });

  test('breaks createdAt ties by id so no post is skipped or repeated', async () => {
    const viewer = await createUser();
    const createdAt = minutesAgo(1);
    const posts = await Promise.all(
      Array.from({ length: 5 }, () => createPost(viewer.id, { createdAt })),
    );
    const expected = posts
      .map((p) => p.id)
      .sort()
      .reverse();

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res: Response = await getFeed(viewer, { limit: 2, ...(cursor ? { cursor } : {}) });
      seen.push(...ids(res));
      cursor = pageOf(res).nextCursor;
    } while (cursor);

    expect(seen).toEqual(expected);
  });

  test('caps the limit at the maximum', async () => {
    const viewer = await createUser();
    await createTimeline(viewer.id, PAGE_LIMIT_MAX + 1);

    const max = await getFeed(viewer, { limit: PAGE_LIMIT_MAX });
    const over = await getFeed(viewer, { limit: PAGE_LIMIT_MAX + 1 });

    expect(pageOf(max).items).toHaveLength(PAGE_LIMIT_MAX);
    expect(pageOf(max).nextCursor).not.toBeNull();
    expect(over.status).toBe(400);
    expect((over.body as ApiErrorBody).error.code).toBe('VALIDATION_ERROR');
  });
});
