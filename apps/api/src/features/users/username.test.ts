import { faker } from '@faker-js/faker';
import { type ApiErrorBody, type ChangeUsernameRequest, type CurrentUser } from '@odin/shared';
import type { Response } from 'supertest';
import request from 'supertest';
import { beforeAll, describe, expect, test } from 'vitest';
import { authHeader } from '../../../test/auth.js';
import { TEST_PASSWORD, createUser } from '../../../test/factories.js';
import { createApp } from '../../app.js';
import { prisma } from '../../core/db.js';

const app = createApp();

function errorOf(res: Response): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

function changeUsername(
  user: { id: string },
  body: ChangeUsernameRequest | Record<string, unknown>,
) {
  return request(app).patch('/api/me/username').set(authHeader(user)).send(body);
}

function storedUsername(id: string): Promise<string> {
  return prisma.user
    .findUniqueOrThrow({ where: { id }, select: { username: true } })
    .then((user) => user.username);
}

beforeAll(() => {
  faker.seed(4016);
});

describe('PATCH /api/me/username', () => {
  test('responds 401 without a token', async () => {
    const res = await request(app)
      .patch('/api/me/username')
      .send({ username: 'new_name', currentPassword: TEST_PASSWORD });

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHORIZED');
  });

  test('changes the username, normalised, and returns the current user', async () => {
    const user = await createUser({ username: 'old_name' });

    const res = await changeUsername(user, {
      username: '  New_Name ',
      currentPassword: TEST_PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(res.body as CurrentUser).toEqual({
      id: user.id,
      username: 'new_name',
      displayName: user.displayName,
      avatarUrl: null,
      isPrivate: false,
      email: user.email,
      emailVerified: true,
      pendingEmail: null,
    });
    expect(await storedUsername(user.id)).toBe('new_name');
  });

  test('the profile moves to the new name and the new name logs in', async () => {
    const user = await createUser({ username: 'old_name' });
    const viewer = await createUser();

    await changeUsername(user, { username: 'new_name', currentPassword: TEST_PASSWORD });

    const oldProfile = await request(app).get('/api/users/old_name').set(authHeader(viewer));
    const newProfile = await request(app).get('/api/users/new_name').set(authHeader(viewer));
    expect(oldProfile.status).toBe(404);
    expect(newProfile.status).toBe(200);
    const res = await request(app)
      .post('/api/auth/login')
      .send({ identifier: 'new_name', password: TEST_PASSWORD });
    expect(res.status).toBe(200);
  });

  test('frees the old name for another account straight away', async () => {
    const user = await createUser({ username: 'old_name' });
    const other = await createUser();

    await changeUsername(user, { username: 'new_name', currentPassword: TEST_PASSWORD });
    const res = await changeUsername(other, {
      username: 'old_name',
      currentPassword: TEST_PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(await storedUsername(other.id)).toBe('old_name');
  });

  test('keeping the current username succeeds without a change', async () => {
    const user = await createUser({ username: 'same_name' });

    const res = await changeUsername(user, {
      username: 'Same_Name',
      currentPassword: TEST_PASSWORD,
    });

    expect(res.status).toBe(200);
    expect((res.body as CurrentUser).username).toBe('same_name');
  });

  test.each([
    ['an active account', null],
    ['a deactivated account', new Date()],
  ])('responds 409 CONFLICT when %s holds the name', async (_case, deactivatedAt) => {
    await createUser({ username: 'taken_name', deactivatedAt });
    const user = await createUser({ username: 'old_name' });

    const res = await changeUsername(user, {
      username: 'taken_name',
      currentPassword: TEST_PASSWORD,
    });

    expect(res.status).toBe(409);
    expect(errorOf(res)).toEqual({
      code: 'CONFLICT',
      message: 'That username is taken',
      details: [{ field: 'username', message: 'That username is taken' }],
    });
    expect(await storedUsername(user.id)).toBe('old_name');
  });

  test('responds 400 on currentPassword when it is wrong and keeps the name', async () => {
    const user = await createUser({ username: 'old_name' });

    const res = await changeUsername(user, {
      username: 'new_name',
      currentPassword: 'not my password',
    });

    expect(res.status).toBe(400);
    expect(errorOf(res)).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Invalid request',
      details: [{ field: 'currentPassword', message: 'Current password is incorrect' }],
    });
    expect(await storedUsername(user.id)).toBe('old_name');
  });

  test.each([
    ['username is missing', { currentPassword: TEST_PASSWORD }, 'username'],
    ['username is not a string', { username: 42, currentPassword: TEST_PASSWORD }, 'username'],
    ['username is too short', { username: 'ab', currentPassword: TEST_PASSWORD }, 'username'],
    [
      'username has invalid characters',
      { username: 'bad-name', currentPassword: TEST_PASSWORD },
      'username',
    ],
    ['username is reserved', { username: 'Settings', currentPassword: TEST_PASSWORD }, 'username'],
    ['currentPassword is missing', { username: 'new_name' }, 'currentPassword'],
    ['currentPassword is empty', { username: 'new_name', currentPassword: '' }, 'currentPassword'],
  ])('responds 400 VALIDATION_ERROR when %s', async (_case, body, field) => {
    const user = await createUser({ username: 'old_name' });

    const res = await changeUsername(user, body);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_ERROR');
    expect(errorOf(res).details).toEqual([{ field, message: expect.any(String) as string }]);
    expect(await storedUsername(user.id)).toBe('old_name');
  });
});
