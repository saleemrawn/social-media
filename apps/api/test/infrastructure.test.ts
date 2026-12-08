import { faker } from '@faker-js/faker';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { beforeAll, describe, expect, test } from 'vitest';
import { config } from '../src/core/config.js';
import { prisma } from '../src/core/db.js';
import { accessTokenFor, authHeader } from './auth.js';
import {
  TEST_PASSWORD,
  createBlock,
  createFollow,
  createFollowRequest,
  createLike,
  createPost,
  createReply,
  createUser,
} from './factories.js';

beforeAll(() => {
  faker.seed(1001);
});

describe('test database', () => {
  test('runs against the test database', () => {
    expect(config.isTest).toBe(true);
    expect(config.databaseUrl).toBe(process.env.DATABASE_URL_TEST);
  });

  test('leaves a user behind for the next test', async () => {
    await createUser();

    expect(await prisma.user.count()).toBe(1);
  });

  test('starts every test with empty tables', async () => {
    expect(await prisma.user.count()).toBe(0);
  });
});

describe('factories', () => {
  test('createUser makes a valid, verified user who can log in with the test password', async () => {
    const user = await createUser();

    expect(user.username).toMatch(/^[a-z0-9_]{3,15}$/);
    expect(user.email).toBe(user.email.toLowerCase());
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
    expect(await bcrypt.compare(TEST_PASSWORD, user.passwordHash)).toBe(true);
  });

  test('createUser applies overrides', async () => {
    const user = await createUser({ username: 'alice', isPrivate: true, emailVerifiedAt: null });

    expect(user).toMatchObject({ username: 'alice', isPrivate: true, emailVerifiedAt: null });
  });

  test('createUser generates unique usernames and emails', async () => {
    const users = await Promise.all(Array.from({ length: 20 }, () => createUser()));

    expect(new Set(users.map((u) => u.username)).size).toBe(20);
    expect(new Set(users.map((u) => u.email)).size).toBe(20);
  });

  test('createReply links parentId and the thread rootId', async () => {
    const author = await createUser();
    const root = await createPost(author.id);
    const reply = await createReply(root, author.id);
    const nested = await createReply(reply, author.id, { content: 'deep' });

    expect(root).toMatchObject({ parentId: null, rootId: null });
    expect(reply).toMatchObject({ parentId: root.id, rootId: root.id });
    expect(nested).toMatchObject({ parentId: reply.id, rootId: root.id, content: 'deep' });
  });

  test('relation factories persist rows', async () => {
    const [a, b] = await Promise.all([createUser(), createUser()]);
    const post = await createPost(b.id);

    await createFollow(a.id, b.id);
    await createFollowRequest(b.id, a.id);
    await createLike(a.id, post.id);
    await createBlock(b.id, a.id);

    expect(await prisma.follow.count()).toBe(1);
    expect(await prisma.followRequest.count()).toBe(1);
    expect(await prisma.like.count()).toBe(1);
    expect(await prisma.block.count()).toBe(1);
  });
});

describe('auth helpers', () => {
  test('accessTokenFor signs { sub } with the configured secret', () => {
    const token = accessTokenFor('user-1');
    const payload = jwt.verify(token, config.jwtAccessSecret, { algorithms: ['HS256'] });

    expect(payload).toMatchObject({ sub: 'user-1' });
  });

  test('authHeader builds a bearer header for the user', () => {
    const { Authorization } = authHeader({ id: 'user-1' });
    const [scheme, token = ''] = Authorization.split(' ');

    expect(scheme).toBe('Bearer');
    expect(jwt.verify(token, config.jwtAccessSecret)).toMatchObject({ sub: 'user-1' });
  });
});
