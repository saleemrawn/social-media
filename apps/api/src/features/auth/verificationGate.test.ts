import { faker } from '@faker-js/faker';
import type { ApiErrorBody } from '@odin/shared';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { createFollow, createLike, createPost, createUser } from '../../../test/factories.js';
import { createApp } from '../../app.js';
import { prisma } from '../../core/db.js';
import type { User } from '../../generated/prisma/client.js';

const app = createApp();

beforeAll(() => {
  faker.seed(2216);
});

function asUser(user: Pick<User, 'id'>) {
  return {
    post: (path: string, body: object = {}) =>
      request(app).post(path).set(authHeader(user)).send(body),
    patch: (path: string, body: object = {}) =>
      request(app).patch(path).set(authHeader(user)).send(body),
    get: (path: string) => request(app).get(path).set(authHeader(user)),
    delete: (path: string) => request(app).delete(path).set(authHeader(user)),
  };
}

function expectNotVerified(res: request.Response): void {
  expect(res.status).toBe(403);
  expect((res.body as ApiErrorBody).error.code).toBe('EMAIL_NOT_VERIFIED');
}

describe('the email verification gate (spec 5.10)', () => {
  test('refuses posts, replies, edits, likes and follows from an unverified user', async () => {
    const viewer = await createUser({ emailVerifiedAt: null });
    const other = await createUser();
    const othersPost = await createPost(other.id);
    const ownPost = await createPost(viewer.id);
    const as = asUser(viewer);

    const responses = [
      await as.post('/api/posts', { content: 'hello' }),
      await as.post('/api/posts', { content: 'a reply', parentId: othersPost.id }),
      await as.patch(`/api/posts/${ownPost.id}`, { content: 'edited' }),
      await as.post(`/api/posts/${othersPost.id}/like`),
      await as.post(`/api/users/${other.username}/follow`),
    ];

    for (const res of responses) expectNotVerified(res);
    expect(await prisma.post.count({ where: { authorId: viewer.id } })).toBe(1);
    expect(await prisma.like.count()).toBe(0);
    expect(await prisma.follow.count()).toBe(0);
    expect(await prisma.followRequest.count()).toBe(0);
  });

  test('checks verification before validating the body', async () => {
    const viewer = await createUser({ emailVerifiedAt: null });

    expectNotVerified(await asUser(viewer).post('/api/posts', {}));
  });

  test('still lets an unverified user read, undo, block and change settings', async () => {
    const viewer = await createUser({ emailVerifiedAt: null });
    const other = await createUser();
    const followed = await createUser();
    const blocked = await createUser();
    const othersPost = await createPost(other.id);
    const ownPost = await createPost(viewer.id);
    await createLike(viewer.id, othersPost.id);
    await createFollow(viewer.id, followed.id);
    const as = asUser(viewer);

    const responses = [
      await as.get('/api/feed'),
      await as.get(`/api/posts/${othersPost.id}`),
      await as.get(`/api/users/${other.username}`),
      await as.get('/api/notifications'),
      await as.get('/api/me'),
      await as.patch('/api/me', { bio: 'still verifying' }),
      await as.delete(`/api/posts/${othersPost.id}/like`),
      await as.delete(`/api/users/${followed.username}/follow`),
      await as.post(`/api/users/${blocked.username}/block`),
      await as.delete(`/api/posts/${ownPost.id}`),
    ];

    for (const res of responses) expect(res.status).toBeLessThan(300);
  });

  test('lets the same user post once verified', async () => {
    const viewer = await createUser({ emailVerifiedAt: null });
    expectNotVerified(await asUser(viewer).post('/api/posts', { content: 'first' }));

    await prisma.user.update({ where: { id: viewer.id }, data: { emailVerifiedAt: new Date() } });

    expect((await asUser(viewer).post('/api/posts', { content: 'first' })).status).toBe(201);
  });
});
