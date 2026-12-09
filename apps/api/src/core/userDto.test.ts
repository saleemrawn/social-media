import { describe, expect, test } from 'vitest';
import { decodeCursor } from './pagination.js';
import { toCurrentUser, toUserPage, toUserSummary } from './userDto.js';

const baseUser = {
  id: 'f2b0c3a4-1111-4222-8333-944455556666',
  username: 'alice',
  displayName: 'Alice Liddell',
  avatarPath: null,
  isPrivate: false,
  email: 'alice@example.com',
  emailVerifiedAt: null,
  pendingEmail: null,
};

describe('toUserSummary', () => {
  test('maps the public fields and a null avatar', () => {
    expect(toUserSummary(baseUser)).toEqual({
      id: baseUser.id,
      username: 'alice',
      displayName: 'Alice Liddell',
      avatarUrl: null,
      isPrivate: false,
    });
  });

  test('builds the avatar URL under /uploads', () => {
    const summary = toUserSummary({ ...baseUser, avatarPath: 'avatars/abc.webp' });

    expect(summary.avatarUrl).toBe('/uploads/avatars/abc.webp');
  });

  test('never leaks private fields', () => {
    expect(toUserSummary(baseUser)).not.toHaveProperty('email');
  });
});

describe('toCurrentUser', () => {
  test('adds email, verification state and pending email', () => {
    const user = toCurrentUser({
      ...baseUser,
      emailVerifiedAt: new Date(),
      pendingEmail: 'new@example.com',
    });

    expect(user).toMatchObject({
      username: 'alice',
      email: 'alice@example.com',
      emailVerified: true,
      pendingEmail: 'new@example.com',
    });
  });

  test('reports an unverified email', () => {
    expect(toCurrentUser(baseUser)).toMatchObject({ emailVerified: false, pendingEmail: null });
  });
});

describe('toUserPage', () => {
  const createdAt = new Date('2026-01-02T03:04:05.000Z');
  const entries = [
    { createdAt, user: baseUser },
    { createdAt, user: { ...baseUser, id: 'f2b0c3a4-1111-4222-8333-944455557777' } },
  ];

  test('maps each entry to a UserSummary with no cursor on the last page', () => {
    const page = toUserPage(entries, 2);

    expect(page.items.map((item) => item.id)).toEqual(entries.map((entry) => entry.user.id));
    expect(page.items[0]).not.toHaveProperty('email');
    expect(page.nextCursor).toBeNull();
  });

  test('points the cursor at the last listed user when another page exists', () => {
    const page = toUserPage(entries, 1);

    expect(page.items).toHaveLength(1);
    expect(decodeCursor(page.nextCursor ?? '')).toEqual({ createdAt, id: baseUser.id });
  });
});
