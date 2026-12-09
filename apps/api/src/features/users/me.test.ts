import { faker } from '@faker-js/faker';
import {
  BIO_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
  type ApiErrorBody,
  type Me,
  type UpdateMeRequest,
} from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createFollowRequest, createNotification, createUser } from '../../../test/factories.js';
import { createApp } from '../../app.js';
import { prisma } from '../../core/db.js';

const app = createApp();
/** One code point, two UTF-16 units: checks limits count code points, not `.length`. */
const EMOJI = '🦉';

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function meOf(res: Response): Me {
  return res.body as Me;
}

function getMe(user: { id: string }) {
  return request(app).get('/api/me').set(authHeader(user));
}

function patchMe(user: { id: string }, body: UpdateMeRequest | Record<string, unknown>) {
  return request(app).patch('/api/me').set(authHeader(user)).send(body);
}

function storedUser(id: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id },
    select: { username: true, email: true, displayName: true, bio: true, isPrivate: true },
  });
}

beforeAll(() => {
  faker.seed(3010);
});

describe('authentication', () => {
  test.each(['get', 'patch'] as const)('%s /api/me responds 401 without a token', async (verb) => {
    const res = await request(app)[verb]('/api/me');

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
  });
});

describe('GET /api/me', () => {
  test('returns the current user with their settings and nothing else', async () => {
    const user = await createUser({
      displayName: 'Ada Lovelace',
      bio: 'First programmer',
      isPrivate: true,
    });

    const res = await getMe(user);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: user.id,
      username: user.username,
      displayName: 'Ada Lovelace',
      avatarUrl: null,
      isPrivate: true,
      email: user.email,
      emailVerified: true,
      pendingEmail: null,
      bio: 'First programmer',
    });
  });

  test('works for an unverified user', async () => {
    const user = await createUser({ emailVerifiedAt: null });

    const res = await getMe(user);

    expect(res.status).toBe(200);
    expect(meOf(res).emailVerified).toBe(false);
  });
});

describe('PATCH /api/me', () => {
  test('updates the display name alone and leaves the other settings', async () => {
    const user = await createUser({ bio: 'Unchanged', isPrivate: true });

    const res = await patchMe(user, { displayName: 'New Name' });

    expect(res.status).toBe(200);
    expect(meOf(res)).toMatchObject({ displayName: 'New Name', bio: 'Unchanged', isPrivate: true });
    expect(await storedUser(user.id)).toMatchObject({
      displayName: 'New Name',
      bio: 'Unchanged',
      isPrivate: true,
    });
  });

  test('updates the bio alone', async () => {
    const user = await createUser({ displayName: 'Same Name' });

    const res = await patchMe(user, { bio: 'A new bio' });

    expect(res.status).toBe(200);
    expect(meOf(res)).toMatchObject({ displayName: 'Same Name', bio: 'A new bio' });
  });

  test('toggles the account private and back', async () => {
    const user = await createUser({ isPrivate: false });

    const goPrivate = await patchMe(user, { isPrivate: true });
    const goPublic = await patchMe(user, { isPrivate: false });

    expect(meOf(goPrivate).isPrivate).toBe(true);
    expect(meOf(goPublic).isPrivate).toBe(false);
    expect((await storedUser(user.id)).isPrivate).toBe(false);
  });

  test('updates every field at once and returns what GET /me then shows', async () => {
    const user = await createUser({ isPrivate: false });

    const res = await patchMe(user, {
      displayName: 'All Three',
      bio: 'Every field',
      isPrivate: true,
    });
    const after = await getMe(user);

    expect(res.status).toBe(200);
    expect(meOf(res)).toMatchObject({
      displayName: 'All Three',
      bio: 'Every field',
      isPrivate: true,
    });
    expect(after.body).toEqual(res.body);
  });

  test('trims the display name and bio', async () => {
    const user = await createUser();

    const res = await patchMe(user, { displayName: '  Padded  ', bio: '\n spaced out \t' });

    expect(res.status).toBe(200);
    expect(meOf(res)).toMatchObject({ displayName: 'Padded', bio: 'spaced out' });
  });

  test('clears the bio with an empty or blank string', async () => {
    const user = await createUser({ bio: 'Something' });

    const res = await patchMe(user, { bio: '   ' });

    expect(res.status).toBe(200);
    expect(meOf(res).bio).toBe('');
  });

  test('accepts a bio of exactly the maximum length in code points', async () => {
    const user = await createUser();
    const bio = EMOJI.repeat(BIO_MAX_LENGTH);

    const res = await patchMe(user, { bio });

    expect(res.status).toBe(200);
    expect(meOf(res).bio).toBe(bio);
  });

  test.each([
    ['a blank display name', { displayName: '   ' }, 'displayName'],
    [
      'a display name over the limit',
      { displayName: 'x'.repeat(DISPLAY_NAME_MAX_LENGTH + 1) },
      'displayName',
    ],
    ['a bio over the limit', { bio: EMOJI.repeat(BIO_MAX_LENGTH + 1) }, 'bio'],
    ['a non-string display name', { displayName: 123 }, 'displayName'],
    ['a null bio', { bio: null }, 'bio'],
    ['a string isPrivate', { isPrivate: 'true' }, 'isPrivate'],
    ['a numeric isPrivate', { isPrivate: 1 }, 'isPrivate'],
    ['a null isPrivate', { isPrivate: null }, 'isPrivate'],
  ])('responds 400 for %s and changes nothing', async (_label, body, field) => {
    const user = await createUser({ displayName: 'Before', bio: 'Before', isPrivate: false });

    const res = await patchMe(user, body);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res).details).toEqual([expect.objectContaining({ field })]);
    expect(await storedUser(user.id)).toMatchObject({
      displayName: 'Before',
      bio: 'Before',
      isPrivate: false,
    });
  });

  test.each([
    ['an empty body', {}],
    ['only unknown fields', { username: 'sneaky', email: 'x@example.com' }],
  ])('responds 400 for %s', async (_label, body) => {
    const user = await createUser();

    const res = await patchMe(user, body);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res).details).toEqual([
      { field: 'body', message: 'Provide displayName, bio or isPrivate' },
    ]);
  });

  test('ignores unknown fields sent alongside a setting', async () => {
    const user = await createUser();

    const res = await patchMe(user, {
      bio: 'Only this',
      username: 'hijacked',
      email: 'hijacked@example.com',
      passwordHash: 'nope',
    });

    expect(res.status).toBe(200);
    expect(await storedUser(user.id)).toMatchObject({
      username: user.username,
      email: user.email,
      bio: 'Only this',
    });
  });

  test('works for an unverified user', async () => {
    const user = await createUser({ emailVerifiedAt: null });

    const res = await patchMe(user, { displayName: 'Still Allowed' });

    expect(res.status).toBe(200);
    expect(meOf(res).displayName).toBe('Still Allowed');
  });

  test('going public accepts every pending follow request', async () => {
    const [user, first, second] = await Promise.all([
      createUser({ isPrivate: true }),
      createUser(),
      createUser({ isPrivate: true }),
    ]);
    const requests = await Promise.all(
      [first, second].map(async (requester) => {
        await createFollowRequest(requester.id, user.id);
        return createNotification(user.id, requester.id, { type: 'FOLLOW_REQUEST' });
      }),
    );

    const res = await patchMe(user, { isPrivate: false });

    expect(res.status).toBe(200);
    expect(meOf(res).isPrivate).toBe(false);
    expect(await prisma.followRequest.count()).toBe(0);
    const follows = await prisma.follow.findMany({
      where: { followingId: user.id },
      select: { followerId: true },
    });
    expect(follows.map((row) => row.followerId).sort()).toEqual([first.id, second.id].sort());
    const received = await prisma.notification.findMany({
      where: { recipientId: user.id },
      orderBy: { id: 'asc' },
    });
    expect(received).toEqual(
      requests
        .map((notification) => ({ ...notification, type: 'FOLLOW' }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
    const accepted = await prisma.notification.findMany({
      where: { type: 'FOLLOW_ACCEPTED', actorId: user.id },
      select: { recipientId: true },
    });
    expect(accepted.map((row) => row.recipientId).sort()).toEqual([first.id, second.id].sort());
  });

  test.each([
    ['staying private', { isPrivate: true }],
    ['changing other settings', { bio: 'Still private' }],
  ] as const)('%s leaves pending follow requests in place', async (_case, body) => {
    const [user, requester] = await Promise.all([createUser({ isPrivate: true }), createUser()]);
    await createFollowRequest(requester.id, user.id);

    const res = await patchMe(user, body);

    expect(res.status).toBe(200);
    expect(await prisma.followRequest.count({ where: { targetId: user.id } })).toBe(1);
    expect(await prisma.follow.count()).toBe(0);
  });

  test('going public with no pending requests changes nothing else', async () => {
    const user = await createUser({ isPrivate: true });

    const res = await patchMe(user, { isPrivate: false });

    expect(res.status).toBe(200);
    expect(await prisma.notification.count()).toBe(0);
  });
});
