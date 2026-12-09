import { faker } from '@faker-js/faker';
import type { ApiErrorBody, FollowResponse, Paginated, UserSummary } from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createFollow, createFollowRequest, createUser } from '../../../test/factories.js';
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

function follow(viewer: { id: string }, username: string) {
  return request(app).post(`/api/users/${username}/follow`).set(authHeader(viewer));
}

function unfollow(viewer: { id: string }, username: string) {
  return request(app).delete(`/api/users/${username}/follow`).set(authHeader(viewer));
}

function list(
  viewer: { id: string },
  username: string,
  which: 'followers' | 'following',
  query: Record<string, string | number> = {},
) {
  return request(app).get(`/api/users/${username}/${which}`).query(query).set(authHeader(viewer));
}

function followExists(followerId: string, followingId: string): Promise<boolean> {
  return prisma.follow.count({ where: { followerId, followingId } }).then((count) => count > 0);
}

function requestExists(requesterId: string, targetId: string): Promise<boolean> {
  return prisma.followRequest
    .count({ where: { requesterId, targetId } })
    .then((count) => count > 0);
}

beforeAll(() => {
  faker.seed(3006);
});

describe('authentication', () => {
  test.each([
    ['post', '/api/users/someone/follow'],
    ['delete', '/api/users/someone/follow'],
    ['get', '/api/users/someone/followers'],
    ['get', '/api/users/someone/following'],
  ] as const)('%s %s responds 401 without a token', async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
  });
});

describe('POST /api/users/:username/follow', () => {
  test('follows a public account at once', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);

    const res = await follow(viewer, target.username);

    expect(res.status).toBe(200);
    expect(res.body as FollowResponse).toEqual({ state: 'following' });
    expect(await followExists(viewer.id, target.id)).toBe(true);
  });

  test('is idempotent', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    await createFollow(viewer.id, target.id);

    const res = await follow(viewer, target.username);

    expect(res.body as FollowResponse).toEqual({ state: 'following' });
    expect(await prisma.follow.count()).toBe(1);
  });

  test('looks the username up case-insensitively', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser({ username: 'target' })]);

    const res = await follow(viewer, 'TARGET');

    expect(res.status).toBe(200);
    expect(await followExists(viewer.id, target.id)).toBe(true);
  });

  test('sends a follow request to a private account', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser({ isPrivate: true })]);

    const first = await follow(viewer, target.username);
    const again = await follow(viewer, target.username);

    expect(first.status).toBe(200);
    expect(first.body as FollowResponse).toEqual({ state: 'requested' });
    expect(again.body as FollowResponse).toEqual({ state: 'requested' });
    expect(await prisma.followRequest.count()).toBe(1);
    expect(await requestExists(viewer.id, target.id)).toBe(true);
    expect(await followExists(viewer.id, target.id)).toBe(false);
  });

  test('reports an existing follow of a private account', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    await createFollow(viewer.id, target.id);

    const res = await follow(viewer, target.username);

    expect(res.body as FollowResponse).toEqual({ state: 'following' });
    expect(await prisma.followRequest.count()).toBe(0);
  });

  test('replaces a stale request when the account is public', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);
    await createFollowRequest(viewer.id, target.id);

    const res = await follow(viewer, target.username);

    expect(res.body as FollowResponse).toEqual({ state: 'following' });
    expect(await requestExists(viewer.id, target.id)).toBe(false);
  });

  test('refuses to follow yourself with 403', async () => {
    const viewer = await createUser();

    const res = await follow(viewer, viewer.username);

    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe('FORBIDDEN');
    expect(await prisma.follow.count()).toBe(0);
  });

  test.each([
    ['an unknown user', false],
    ['a deactivated user', true],
  ])('responds 404 for %s', async (_case, deactivated) => {
    const [viewer, target] = await Promise.all([
      createUser(),
      createUser({ deactivatedAt: deactivated ? new Date() : null }),
    ]);

    const res = await follow(viewer, deactivated ? target.username : 'nobody');

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe('NOT_FOUND');
    expect(await prisma.follow.count()).toBe(0);
  });
});

describe('DELETE /api/users/:username/follow', () => {
  test('unfollows', async () => {
    const [viewer, target, other] = await Promise.all([createUser(), createUser(), createUser()]);
    await Promise.all([
      createFollow(viewer.id, target.id),
      createFollow(target.id, viewer.id),
      createFollow(other.id, target.id),
    ]);

    const res = await unfollow(viewer, target.username);

    expect(res.status).toBe(204);
    expect(await followExists(viewer.id, target.id)).toBe(false);
    expect(await prisma.follow.count()).toBe(2);
  });

  test('cancels a pending request', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    await createFollowRequest(viewer.id, target.id);

    const res = await unfollow(viewer, target.username);

    expect(res.status).toBe(204);
    expect(await requestExists(viewer.id, target.id)).toBe(false);
  });

  test('is idempotent', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);

    const res = await unfollow(viewer, target.username);

    expect(res.status).toBe(204);
  });

  test('responds 404 for an unknown user', async () => {
    const viewer = await createUser();

    const res = await unfollow(viewer, 'nobody');

    expect(res.status).toBe(404);
  });
});

describe('GET /api/users/:username/followers and /following', () => {
  test('lists followers, newest follow first, as UserSummaries', async () => {
    const [viewer, target, early, late] = await Promise.all([
      createUser(),
      createUser(),
      createUser(),
      createUser({ username: 'late_fan' }),
    ]);
    await createFollow(early.id, target.id, { createdAt: minutesAgo(5) });
    await createFollow(late.id, target.id, { createdAt: minutesAgo(1) });
    await createFollow(target.id, viewer.id);

    const res = await list(viewer, target.username, 'followers');

    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([late.id, early.id]);
    expect(pageOf(res).items[0]).toEqual({
      id: late.id,
      username: 'late_fan',
      displayName: late.displayName,
      avatarUrl: null,
      isPrivate: false,
    });
    expect(pageOf(res).nextCursor).toBeNull();
  });

  test('lists followed accounts, newest follow first', async () => {
    const [viewer, target, early, late] = await Promise.all([
      createUser(),
      createUser(),
      createUser(),
      createUser(),
    ]);
    await createFollow(target.id, early.id, { createdAt: minutesAgo(5) });
    await createFollow(target.id, late.id, { createdAt: minutesAgo(1) });
    await createFollow(viewer.id, target.id);

    const res = await list(viewer, target.username, 'following');

    expect(ids(res)).toEqual([late.id, early.id]);
  });

  test('leaves out deactivated users', async () => {
    const [viewer, target, gone] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ deactivatedAt: new Date() }),
    ]);
    await Promise.all([createFollow(gone.id, target.id), createFollow(target.id, gone.id)]);

    const followers = await list(viewer, target.username, 'followers');
    const following = await list(viewer, target.username, 'following');

    expect(ids(followers)).toEqual([]);
    expect(ids(following)).toEqual([]);
  });

  test('includes private users the viewer does not follow', async () => {
    const [viewer, target, privateFan, privateFollowed] = await Promise.all([
      createUser(),
      createUser(),
      createUser({ isPrivate: true }),
      createUser({ isPrivate: true }),
    ]);
    await Promise.all([
      createFollow(privateFan.id, target.id),
      createFollow(target.id, privateFollowed.id),
    ]);

    const followers = await list(viewer, target.username, 'followers');
    const following = await list(viewer, target.username, 'following');

    expect(ids(followers)).toEqual([privateFan.id]);
    expect(ids(following)).toEqual([privateFollowed.id]);
  });

  test('shows a private account its own private follower', async () => {
    const [owner, privateFan] = await Promise.all([
      createUser({ isPrivate: true }),
      createUser({ isPrivate: true }),
    ]);
    await createFollow(privateFan.id, owner.id);

    const res = await list(owner, owner.username, 'followers');

    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([privateFan.id]);
  });

  test.each(['followers', 'following'] as const)(
    'responds 403 for %s of a private account to a non-follower',
    async (which) => {
      const [viewer, target] = await Promise.all([createUser(), createUser({ isPrivate: true })]);

      const res = await list(viewer, target.username, which);

      expect(res.status).toBe(403);
      expect(errorOf(res).code).toBe('FORBIDDEN');
    },
  );

  test.each(['followers', 'following'] as const)(
    'lists %s of a private account to a follower',
    async (which) => {
      const [viewer, target] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
      await createFollow(viewer.id, target.id);

      const res = await list(viewer, target.username, which);

      expect(res.status).toBe(200);
    },
  );

  test.each(['followers', 'following'] as const)(
    'pages %s through createdAt ties without skipping anyone',
    async (which) => {
      const [viewer, target] = await Promise.all([createUser(), createUser()]);
      const others = await Promise.all(Array.from({ length: 5 }, () => createUser()));
      const createdAt = minutesAgo(1);
      await Promise.all(
        others.map((other) =>
          which === 'followers'
            ? createFollow(other.id, target.id, { createdAt })
            : createFollow(target.id, other.id, { createdAt }),
        ),
      );
      const expected = others
        .map((other) => other.id)
        .sort()
        .reverse();

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const res: Response = await list(viewer, target.username, which, {
          limit: 2,
          ...(cursor ? { cursor } : {}),
        });
        seen.push(...ids(res));
        cursor = pageOf(res).nextCursor;
      } while (cursor);

      expect(seen).toEqual(expected);
    },
  );

  test.each(['followers', 'following'] as const)(
    'responds 404 for %s of a deactivated user',
    async (which) => {
      const [viewer, gone] = await Promise.all([
        createUser(),
        createUser({ deactivatedAt: new Date() }),
      ]);

      const res = await list(viewer, gone.username, which);

      expect(res.status).toBe(404);
    },
  );

  test('rejects an invalid limit', async () => {
    const [viewer, target] = await Promise.all([createUser(), createUser()]);

    const res = await list(viewer, target.username, 'followers', { limit: 0 });

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
  });
});
