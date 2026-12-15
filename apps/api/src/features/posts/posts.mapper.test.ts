import { describe, expect, test } from 'vitest';
import type { PostRow } from '../../core/postDto.js';
import { toThreadPost } from './posts.mapper.js';

const VIEWER_ID = '0d6f5c1e-0000-4000-8000-00000000000a';
const CREATED_AT = new Date('2026-12-01T10:00:00.000Z');

function row(overrides: Partial<PostRow> = {}): PostRow {
  return {
    id: '0d6f5c1e-0000-4000-8000-0000000000p1',
    content: 'hello',
    parentId: null,
    createdAt: CREATED_AT,
    editedAt: null,
    deletedAt: null,
    author: {
      id: '0d6f5c1e-0000-4000-8000-0000000000u1',
      username: 'alice',
      displayName: 'Alice',
      avatarPath: null,
      isPrivate: false,
      deactivatedAt: null,
      followers: [],
      blocking: [],
      blockedBy: [],
    },
    images: [],
    likes: [],
    _count: { likes: 3, replies: 2 },
    ...overrides,
  };
}

describe('toThreadPost', () => {
  test('returns the PostDTO when the author is visible', () => {
    expect(toThreadPost(row(), VIEWER_ID)).toMatchObject({ id: row().id, content: 'hello' });
  });

  test('returns only a placeholder when the author is hidden', () => {
    const hidden = row({
      parentId: 'parent-id',
      author: { ...row().author, deactivatedAt: new Date() },
    });

    expect(toThreadPost(hidden, VIEWER_ID)).toEqual({
      id: hidden.id,
      parentId: 'parent-id',
      unavailable: true,
    });
  });

  test('hides a private author from a non-follower and shows them to a follower', () => {
    const author = { ...row().author, isPrivate: true };
    const hidden = row({ author });
    const followed = row({ author: { ...author, followers: [{ followerId: VIEWER_ID }] } });

    expect(toThreadPost(hidden, VIEWER_ID)).toMatchObject({ unavailable: true });
    expect(toThreadPost(followed, VIEWER_ID)).toMatchObject({ id: followed.id, content: 'hello' });
  });
});
