import { faker } from '@faker-js/faker';
import type {
  LikeResponse,
  Paginated,
  PostDTO,
  Profile,
  ThreadPost,
  ThreadResponse,
  UserSearchResponse,
  UserSummary,
} from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import {
  createBlock,
  createFollow,
  createFollowRequest,
  createLike,
  createNotification,
  createPost,
  createReply,
  createUser,
} from '../../../test/factories.js';
import { createApp } from '../../app.js';
import { prisma } from '../../core/db.js';
import { createNotification as notify } from '../notifications/index.js';

/**
 * What a block hides (spec 5.1 rule 2, 5.5), across the features that read `core/visibility`.
 * Most cases run once per direction: a block hides the pair from each other either way.
 */

const app = createApp();

type Viewer = { id: string };

function get(viewer: Viewer, path: string, query: Record<string, string | number> = {}) {
  return request(app).get(path).query(query).set(authHeader(viewer));
}

function ids(res: Response): string[] {
  return (res.body as Paginated<{ id: string }>).items.map((item) => item.id);
}

const DIRECTIONS = [
  ['the viewer blocks them', (viewerId: string, otherId: string) => createBlock(viewerId, otherId)],
  ['they block the viewer', (viewerId: string, otherId: string) => createBlock(otherId, viewerId)],
] as const;

beforeAll(() => {
  faker.seed(3010);
});

describe('profiles', () => {
  const tabs = ['posts', 'replies', 'likes', 'followers', 'following'] as const;

  test('the blocker still sees the header, with relationship.blocking', async () => {
    const [viewer, user] = await Promise.all([createUser(), createUser()]);
    await createBlock(viewer.id, user.id);

    const res = await get(viewer, `/api/users/${user.username}`);

    expect(res.status).toBe(200);
    expect((res.body as Profile).relationship.blocking).toBe(true);
  });

  test('the blocked user gets 404, as for an unknown account', async () => {
    const [viewer, user] = await Promise.all([createUser(), createUser()]);
    await createBlock(user.id, viewer.id);

    const res = await get(viewer, `/api/users/${user.username}`);

    expect(res.status).toBe(404);
  });

  test.each(tabs)('the blocker gets 403 for the %s tab', async (tab) => {
    const [viewer, user] = await Promise.all([createUser(), createUser()]);
    await createBlock(viewer.id, user.id);

    const res = await get(viewer, `/api/users/${user.username}/${tab}`);

    expect(res.status).toBe(403);
    expect((res.body as { error: { message: string } }).error.message).toMatch(/blocked/);
  });

  test.each(tabs)('the blocked user gets 404 for the %s tab', async (tab) => {
    const [viewer, user] = await Promise.all([createUser(), createUser()]);
    await createBlock(user.id, viewer.id);

    const res = await get(viewer, `/api/users/${user.username}/${tab}`);

    expect(res.status).toBe(404);
  });

  test.each(DIRECTIONS)('follow counts leave the user out when %s', async (_, blockPair) => {
    const [viewer, user, other] = await Promise.all([createUser(), createUser(), createUser()]);
    await Promise.all([createFollow(other.id, user.id), createFollow(user.id, other.id)]);
    await blockPair(viewer.id, other.id);

    const res = await get(viewer, `/api/users/${user.username}`);

    expect(res.body as Profile).toMatchObject({ followerCount: 0, followingCount: 0 });
  });
});

describe('search and user lists', () => {
  test.each(DIRECTIONS)('search leaves the user out when %s', async (_, blockPair) => {
    const [viewer, user] = await Promise.all([
      createUser(),
      createUser({ username: 'blocksearch_one' }),
    ]);
    await blockPair(viewer.id, user.id);

    const res = await get(viewer, '/api/users/search', { q: 'blocksearch' });

    expect((res.body as UserSearchResponse).items).toEqual([]);
  });

  test.each(DIRECTIONS)('follow lists leave the user out when %s', async (_, blockPair) => {
    const [viewer, user, other] = await Promise.all([createUser(), createUser(), createUser()]);
    await Promise.all([createFollow(other.id, user.id), createFollow(user.id, other.id)]);
    await blockPair(viewer.id, other.id);

    const followers = await get(viewer, `/api/users/${user.username}/followers`);
    const following = await get(viewer, `/api/users/${user.username}/following`);

    expect(ids(followers)).toEqual([]);
    expect(ids(following)).toEqual([]);
  });

  test('follow requests leave out a user the viewer blocks', async () => {
    const [viewer, requester] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    await Promise.all([
      createFollowRequest(requester.id, viewer.id),
      createBlock(viewer.id, requester.id),
    ]);

    const res = await get(viewer, '/api/me/follow-requests');

    expect((res.body as Paginated<UserSummary>).items).toEqual([]);
  });
});

describe('follows', () => {
  test('following a user the viewer blocks responds 403', async () => {
    const [viewer, user] = await Promise.all([createUser(), createUser()]);
    await createBlock(viewer.id, user.id);

    const res = await request(app)
      .post(`/api/users/${user.username}/follow`)
      .set(authHeader(viewer));

    expect(res.status).toBe(403);
    expect(await prisma.follow.count()).toBe(0);
  });

  test('following a user who blocks the viewer responds 404', async () => {
    const [viewer, user] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    await createBlock(user.id, viewer.id);

    const res = await request(app)
      .post(`/api/users/${user.username}/follow`)
      .set(authHeader(viewer));

    expect(res.status).toBe(404);
    expect(await prisma.followRequest.count()).toBe(0);
  });
});

describe('posts and threads', () => {
  test.each(DIRECTIONS)('a direct fetch responds 404 when %s', async (_, blockPair) => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    await blockPair(viewer.id, author.id);

    const res = await get(viewer, `/api/posts/${post.id}`);

    expect(res.status).toBe(404);
  });

  test.each(DIRECTIONS)('a reply responds 404 when %s', async (_, blockPair) => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    await blockPair(viewer.id, author.id);

    const res = await request(app)
      .post('/api/posts')
      .set(authHeader(viewer))
      .send({ content: 'hello', parentId: post.id });

    expect(res.status).toBe(404);
    expect(await prisma.notification.count()).toBe(0);
  });

  test.each(DIRECTIONS)(
    'a thread shows their posts as unavailable when %s',
    async (_, blockPair) => {
      const [viewer, author, other] = await Promise.all([createUser(), createUser(), createUser()]);
      const root = await createPost(other.id);
      const ancestor = await createReply(root, author.id);
      const focus = await createReply(ancestor, other.id);
      const hiddenReply = await createReply(focus, author.id);
      await blockPair(viewer.id, author.id);

      const thread = await get(viewer, `/api/posts/${focus.id}`);
      const replies = await get(viewer, `/api/posts/${focus.id}/replies`);

      const { ancestors, post } = thread.body as ThreadResponse;
      expect(ancestors[1]).toEqual({ id: ancestor.id, parentId: root.id, unavailable: true });
      expect(post.replyCount).toBe(0);
      expect((replies.body as Paginated<ThreadPost>).items).toEqual([
        { id: hiddenReply.id, parentId: focus.id, unavailable: true },
      ]);
    },
  );
});

describe('feed', () => {
  test.each(DIRECTIONS)('leaves out a followed author when %s', async (_, blockPair) => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    await Promise.all([createFollow(viewer.id, author.id), createPost(author.id)]);
    await blockPair(viewer.id, author.id);

    const res = await get(viewer, '/api/feed');

    expect(ids(res)).toEqual([]);
  });
});

describe('likes', () => {
  test.each(DIRECTIONS)('liking their post responds 404 when %s', async (_, blockPair) => {
    const [viewer, author] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(author.id);
    await blockPair(viewer.id, author.id);

    const liked = await request(app).post(`/api/posts/${post.id}/like`).set(authHeader(viewer));
    const unliked = await request(app).delete(`/api/posts/${post.id}/like`).set(authHeader(viewer));

    expect(liked.status).toBe(404);
    expect(unliked.status).toBe(404);
    expect(await prisma.like.count()).toBe(0);
  });

  test.each(DIRECTIONS)('likeCount leaves out their likes when %s', async (_, blockPair) => {
    const [viewer, author, liker] = await Promise.all([createUser(), createUser(), createUser()]);
    const post = await createPost(author.id);
    await createLike(liker.id, post.id);
    await blockPair(viewer.id, liker.id);

    const res = await request(app).post(`/api/posts/${post.id}/like`).set(authHeader(viewer));

    expect(res.body as LikeResponse).toEqual({ likeCount: 1, likedByMe: true });
  });

  test.each(DIRECTIONS)('the Likes tab leaves out their posts when %s', async (_, blockPair) => {
    const [viewer, user, author] = await Promise.all([createUser(), createUser(), createUser()]);
    const post = await createPost(author.id);
    await createLike(user.id, post.id);
    await blockPair(viewer.id, author.id);

    const res = await get(viewer, `/api/users/${user.username}/likes`);

    expect((res.body as Paginated<PostDTO>).items).toEqual([]);
  });
});

describe('notifications', () => {
  test.each(DIRECTIONS)('the list and count leave out the actor when %s', async (_, blockPair) => {
    const [viewer, actor] = await Promise.all([createUser(), createUser()]);
    await createNotification(viewer.id, actor.id);
    await blockPair(viewer.id, actor.id);

    const list = await get(viewer, '/api/notifications');
    const unread = await get(viewer, '/api/notifications/unread-count');

    expect(ids(list)).toEqual([]);
    expect(unread.body).toEqual({ count: 0 });
  });

  test.each(DIRECTIONS)('none is created between the pair when %s', async (_, blockPair) => {
    const [viewer, actor] = await Promise.all([createUser(), createUser()]);
    await blockPair(viewer.id, actor.id);

    await notify(prisma, { type: 'FOLLOW', actorId: actor.id, recipientId: viewer.id });

    expect(await prisma.notification.count()).toBe(0);
  });

  test('a block between other users does not stop a notification', async () => {
    const [viewer, actor, other] = await Promise.all([createUser(), createUser(), createUser()]);
    await createBlock(viewer.id, other.id);

    await notify(prisma, { type: 'FOLLOW', actorId: actor.id, recipientId: viewer.id });

    expect(await prisma.notification.count()).toBe(1);
  });
});
