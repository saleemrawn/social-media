import { faker } from '@faker-js/faker';
import {
  USER_SEARCH_MAX_RESULTS,
  USER_SEARCH_QUERY_MAX_LENGTH,
  type ApiErrorBody,
  type Paginated,
  type PostDTO,
  type Profile,
  type UserReply,
  type UserSearchResponse,
} from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import {
  createBlock,
  createFollow,
  createFollowRequest,
  createPost,
  createReply,
  createUser,
} from '../../../test/factories.js';
import { createApp } from '../../app.js';

const app = createApp();

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function profileOf(res: Response): Profile {
  return res.body as Profile;
}

function searchOf(res: Response): UserSearchResponse {
  return res.body as UserSearchResponse;
}

function pageOf<T>(res: Response): Paginated<T> {
  return res.body as Paginated<T>;
}

function ids(items: readonly { id: string }[]): string[] {
  return items.map((item) => item.id);
}

/** Distinct, increasing timestamps so ordering assertions don't depend on insert speed. */
function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60_000);
}

function get(viewer: { id: string }, path: string, query: Record<string, string | number> = {}) {
  return request(app).get(path).query(query).set(authHeader(viewer));
}

beforeAll(() => {
  faker.seed(3005);
});

describe('authentication', () => {
  test.each([
    '/api/users/search?q=a',
    '/api/users/someone',
    '/api/users/someone/posts',
    '/api/users/someone/replies',
  ])('GET %s responds 401 without a token', async (path) => {
    const res = await request(app).get(path);

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
  });
});

describe('GET /api/users/:username', () => {
  test('returns the profile with counts and an empty relationship', async () => {
    const [viewer, user] = await Promise.all([
      createUser(),
      createUser({ username: 'profiled', bio: 'Hello there' }),
    ]);

    const res = await get(viewer, '/api/users/profiled');

    expect(res.status).toBe(200);
    expect(profileOf(res)).toEqual({
      id: user.id,
      username: 'profiled',
      displayName: user.displayName,
      avatarUrl: null,
      isPrivate: false,
      bio: 'Hello there',
      createdAt: user.createdAt.toISOString(),
      followerCount: 0,
      followingCount: 0,
      postCount: 0,
      relationship: { following: false, followedBy: false, requested: false, blocking: false },
    });
  });

  test('looks the username up case-insensitively', async () => {
    const [viewer, user] = await Promise.all([createUser(), createUser({ username: 'mixed' })]);

    const res = await get(viewer, '/api/users/MiXeD');

    expect(res.status).toBe(200);
    expect(profileOf(res).id).toBe(user.id);
  });

  test('shows a private account’s header', async () => {
    const [viewer] = await Promise.all([
      createUser(),
      createUser({ username: 'secret', isPrivate: true }),
    ]);

    const res = await get(viewer, '/api/users/secret');

    expect(res.status).toBe(200);
    expect(profileOf(res).isPrivate).toBe(true);
  });

  test.each([
    ['an unknown user', 'nobody'],
    ['a deactivated user', 'gone'],
    ['a malformed username', 'not a username!'],
  ])('responds 404 for %s', async (_case, username) => {
    const viewer = await createUser();
    await createUser({ username: 'gone', deactivatedAt: new Date() });

    const res = await get(viewer, `/api/users/${encodeURIComponent(username)}`);

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe('NOT_FOUND');
  });

  test('counts visible follows and every live post, replies included', async () => {
    const [viewer, user, fan, followed, goneFan, goneFollowed] = await Promise.all([
      createUser(),
      createUser(),
      createUser(),
      createUser(),
      createUser({ deactivatedAt: new Date() }),
      createUser({ deactivatedAt: new Date() }),
    ]);
    await Promise.all([
      createFollow(fan.id, user.id),
      createFollow(goneFan.id, user.id),
      createFollow(user.id, followed.id),
      createFollow(user.id, goneFollowed.id),
    ]);
    const post = await createPost(user.id);
    await createReply(post, user.id);
    await createPost(user.id, { deletedAt: new Date() });

    const res = await get(viewer, `/api/users/${user.username}`);

    expect(profileOf(res)).toMatchObject({ followerCount: 1, followingCount: 1, postCount: 2 });
  });

  test('counts private users in follows, even ones the viewer does not follow', async () => {
    const [viewer, user, privateFan, privateFollowed] = await Promise.all([
      createUser(),
      createUser({ isPrivate: true }),
      createUser({ isPrivate: true }),
      createUser({ isPrivate: true }),
    ]);
    await Promise.all([
      createFollow(privateFan.id, user.id),
      createFollow(user.id, privateFollowed.id),
    ]);

    const res = await get(viewer, `/api/users/${user.username}`);

    expect(res.status).toBe(200);
    expect(profileOf(res)).toMatchObject({ followerCount: 1, followingCount: 1 });
  });

  test.each([
    ['following', (viewerId: string, userId: string) => createFollow(viewerId, userId)],
    ['followedBy', (viewerId: string, userId: string) => createFollow(userId, viewerId)],
    ['requested', (viewerId: string, userId: string) => createFollowRequest(viewerId, userId)],
    ['blocking', (viewerId: string, userId: string) => createBlock(viewerId, userId)],
  ] as const)('reports relationship.%s', async (flag, relate) => {
    const [viewer, user] = await Promise.all([createUser(), createUser()]);
    await relate(viewer.id, user.id);

    const res = await get(viewer, `/api/users/${user.username}`);

    expect(profileOf(res).relationship).toEqual({
      following: false,
      followedBy: false,
      requested: false,
      blocking: false,
      [flag]: true,
    });
  });

  test('does not report relationships between other users', async () => {
    const [viewer, user, other] = await Promise.all([createUser(), createUser(), createUser()]);
    await Promise.all([createFollow(other.id, user.id), createFollow(user.id, other.id)]);

    const res = await get(viewer, `/api/users/${user.username}`);

    expect(profileOf(res).relationship).toEqual({
      following: false,
      followedBy: false,
      requested: false,
      blocking: false,
    });
  });
});

describe('GET /api/users/search', () => {
  test('matches a username or display name prefix, case-insensitively, by username', async () => {
    const [viewer, byName, byDisplay] = await Promise.all([
      createUser({ username: 'viewer', displayName: 'Viewer' }),
      createUser({ username: 'zeta_one', displayName: 'Someone' }),
      createUser({ username: 'abc', displayName: 'Zeta Two' }),
      createUser({ username: 'other', displayName: 'Not Zeta' }),
    ]);

    const res = await get(viewer, '/api/users/search', { q: 'ZeT' });

    expect(res.status).toBe(200);
    expect(ids(searchOf(res).items)).toEqual([byDisplay.id, byName.id]);
    expect(searchOf(res).items[1]).toEqual({
      id: byName.id,
      username: 'zeta_one',
      displayName: 'Someone',
      avatarUrl: null,
      isPrivate: false,
    });
  });

  test('matches underscores and percent signs literally', async () => {
    const [viewer, literal] = await Promise.all([
      createUser({ username: 'viewer', displayName: 'Viewer' }),
      createUser({ username: 'ab_x', displayName: 'First' }),
      createUser({ username: 'abcx', displayName: 'Second' }),
      createUser({ username: 'pct', displayName: '100 percent' }),
    ]);

    const underscore = await get(viewer, '/api/users/search', { q: 'ab_' });
    const percent = await get(viewer, '/api/users/search', { q: '%' });

    expect(ids(searchOf(underscore).items)).toEqual([literal.id]);
    expect(searchOf(percent).items).toEqual([]);
  });

  test('includes private accounts and leaves out deactivated ones', async () => {
    const [viewer, hidden] = await Promise.all([
      createUser({ username: 'viewer', displayName: 'Viewer' }),
      createUser({ username: 'match_private', displayName: 'P', isPrivate: true }),
      createUser({ username: 'match_gone', displayName: 'G', deactivatedAt: new Date() }),
    ]);

    const res = await get(viewer, '/api/users/search', { q: 'match' });

    expect(ids(searchOf(res).items)).toEqual([hidden.id]);
  });

  test(`returns at most ${USER_SEARCH_MAX_RESULTS} users`, async () => {
    const viewer = await createUser({ username: 'viewer', displayName: 'Viewer' });
    const usernames = Array.from(
      { length: USER_SEARCH_MAX_RESULTS + 1 },
      (_, index) => `cap_${String(index).padStart(2, '0')}`,
    );
    await Promise.all(usernames.map((username) => createUser({ username, displayName: 'Cap' })));

    const res = await get(viewer, '/api/users/search', { q: 'cap' });

    expect(searchOf(res).items.map((user) => user.username)).toEqual(
      usernames.slice(0, USER_SEARCH_MAX_RESULTS),
    );
  });

  test.each([
    ['missing', {}],
    ['blank', { q: '   ' }],
    ['too long', { q: 'a'.repeat(USER_SEARCH_QUERY_MAX_LENGTH + 1) }],
  ])('rejects a %s query with 400 VALIDATION_ERROR', async (_case, query) => {
    const viewer = await createUser();

    const res = await get(viewer, '/api/users/search', query);

    expect(res.status).toBe(400);
    expect(errorOf(res)).toMatchObject({ code: 'VALIDATION_ERROR', details: [{ field: 'q' }] });
  });

  test('rejects a repeated query parameter', async () => {
    const viewer = await createUser();

    const res = await request(app).get('/api/users/search?q=a&q=b').set(authHeader(viewer));

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/users/:username/posts', () => {
  test('lists live top-level posts, newest first, as PostDTOs', async () => {
    const [viewer, user] = await Promise.all([createUser(), createUser()]);
    const older = await createPost(user.id, { createdAt: minutesAgo(3) });
    const newer = await createPost(user.id, { createdAt: minutesAgo(1) });
    await createReply(older, user.id, { createdAt: minutesAgo(2) });
    await createPost(user.id, { deletedAt: new Date() });
    await createPost(viewer.id);

    const res = await get(viewer, `/api/users/${user.username}/posts`);

    expect(res.status).toBe(200);
    expect(ids(pageOf<PostDTO>(res).items)).toEqual([newer.id, older.id]);
    expect(pageOf<PostDTO>(res).items[0]).toMatchObject({
      author: { id: user.id },
      deleted: false,
      likedByMe: false,
    });
    expect(pageOf<PostDTO>(res).nextCursor).toBeNull();
  });

  test('pages with a cursor', async () => {
    const [viewer, user] = await Promise.all([createUser(), createUser()]);
    const posts = await Promise.all(
      [1, 2, 3].map((minutes) => createPost(user.id, { createdAt: minutesAgo(minutes) })),
    );

    const first = await get(viewer, `/api/users/${user.username}/posts`, { limit: 2 });
    const second = await get(viewer, `/api/users/${user.username}/posts`, {
      limit: 2,
      cursor: pageOf<PostDTO>(first).nextCursor ?? '',
    });

    expect(ids(pageOf<PostDTO>(first).items)).toEqual(ids(posts.slice(0, 2)));
    expect(ids(pageOf<PostDTO>(second).items)).toEqual(ids(posts.slice(2)));
    expect(pageOf<PostDTO>(second).nextCursor).toBeNull();
  });

  test('responds 404 for a deactivated user', async () => {
    const [viewer, gone] = await Promise.all([
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    await createPost(gone.id);

    const res = await get(viewer, `/api/users/${gone.username}/posts`);

    expect(res.status).toBe(404);
  });

  test('rejects an invalid cursor', async () => {
    const [viewer, user] = await Promise.all([createUser(), createUser()]);

    const res = await get(viewer, `/api/users/${user.username}/posts`, { cursor: 'nope' });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/users/:username/replies', () => {
  test('lists live replies, newest first, each with its parent', async () => {
    const [viewer, user, other] = await Promise.all([createUser(), createUser(), createUser()]);
    const parent = await createPost(other.id, { createdAt: minutesAgo(10) });
    const older = await createReply(parent, user.id, { createdAt: minutesAgo(3) });
    const newer = await createReply(older, user.id, { createdAt: minutesAgo(1) });
    await createReply(parent, user.id, { deletedAt: new Date() });
    await createPost(user.id);

    const res = await get(viewer, `/api/users/${user.username}/replies`);

    expect(res.status).toBe(200);
    const items = pageOf<UserReply>(res).items;
    expect(items.map((item) => item.post.id)).toEqual([newer.id, older.id]);
    expect(items.map((item) => item.parent.id)).toEqual([older.id, parent.id]);
    expect(items[1]).toMatchObject({
      post: { id: older.id, parentId: parent.id, author: { id: user.id } },
      parent: { id: parent.id, content: parent.content, author: { id: other.id } },
    });
  });

  test('shows a deleted parent as a tombstone', async () => {
    const [viewer, user, other] = await Promise.all([createUser(), createUser(), createUser()]);
    const parent = await createPost(other.id, { deletedAt: new Date() });
    await createReply(parent, user.id);

    const res = await get(viewer, `/api/users/${user.username}/replies`);

    expect(pageOf<UserReply>(res).items[0]?.parent).toMatchObject({
      id: parent.id,
      deleted: true,
      content: '',
    });
  });

  test('shows a parent by a hidden author as unavailable', async () => {
    const [viewer, user, gone] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    const parent = await createPost(gone.id);
    await createReply(parent, user.id);

    const res = await get(viewer, `/api/users/${user.username}/replies`);

    expect(pageOf<UserReply>(res).items[0]?.parent).toEqual({
      id: parent.id,
      parentId: null,
      unavailable: true,
    });
  });

  test('pages with a cursor', async () => {
    const [viewer, user, other] = await Promise.all([createUser(), createUser(), createUser()]);
    const parent = await createPost(other.id, { createdAt: minutesAgo(10) });
    const replies = await Promise.all(
      [1, 2, 3].map((minutes) => createReply(parent, user.id, { createdAt: minutesAgo(minutes) })),
    );

    const first = await get(viewer, `/api/users/${user.username}/replies`, { limit: 2 });
    const second = await get(viewer, `/api/users/${user.username}/replies`, {
      limit: 2,
      cursor: pageOf<UserReply>(first).nextCursor ?? '',
    });

    const postIds = (res: Response) => pageOf<UserReply>(res).items.map((item) => item.post.id);
    expect(postIds(first)).toEqual(ids(replies.slice(0, 2)));
    expect(postIds(second)).toEqual(ids(replies.slice(2)));
  });

  test('responds 404 for an unknown user', async () => {
    const viewer = await createUser();

    const res = await get(viewer, '/api/users/nobody/replies');

    expect(res.status).toBe(404);
  });
});

describe('private accounts', () => {
  const tabs = ['posts', 'replies'] as const;

  /** A private account with one live post and one live reply. */
  async function privateAuthor() {
    const author = await createUser({ isPrivate: true });
    const post = await createPost(author.id);
    await createReply(post, author.id);
    return author;
  }

  test.each(tabs)('hides the %s tab from a non-follower with 403', async (tab) => {
    const [viewer, author] = await Promise.all([createUser(), privateAuthor()]);

    const res = await get(viewer, `/api/users/${author.username}/${tab}`);

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe('FORBIDDEN');
  });

  test.each(tabs)('still hides the %s tab while a request is pending', async (tab) => {
    const [viewer, author] = await Promise.all([createUser(), privateAuthor()]);
    await createFollowRequest(viewer.id, author.id);

    const res = await get(viewer, `/api/users/${author.username}/${tab}`);

    expect(res.status).toBe(403);
  });

  test.each(tabs)('shows the %s tab to a follower', async (tab) => {
    const [viewer, author] = await Promise.all([createUser(), privateAuthor()]);
    await createFollow(viewer.id, author.id);

    const res = await get(viewer, `/api/users/${author.username}/${tab}`);

    expect(res.status).toBe(200);
    expect(pageOf(res).items).toHaveLength(1);
  });

  test.each(tabs)('shows the %s tab to the account itself', async (tab) => {
    const author = await privateAuthor();

    const res = await get(author, `/api/users/${author.username}/${tab}`);

    expect(res.status).toBe(200);
    expect(pageOf(res).items).toHaveLength(1);
  });

  test('shows a reply’s private parent as unavailable to a non-follower', async () => {
    const [viewer, author, hidden] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ isPrivate: true }),
    ]);
    const parent = await createPost(hidden.id);
    await createReply(parent, author.id);

    const res = await get(viewer, `/api/users/${author.username}/replies`);

    expect(pageOf<UserReply>(res).items[0]?.parent).toEqual({
      id: parent.id,
      parentId: null,
      unavailable: true,
    });
  });
});
