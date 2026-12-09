import { describe, expect, test } from 'vitest';
import { toPostDTO, toThreadPost, type PostRow } from './posts.mapper.js';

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
    },
    likes: [],
    _count: { likes: 3, replies: 2 },
    ...overrides,
  };
}

describe('toPostDTO', () => {
  test('maps a live post', () => {
    expect(toPostDTO(row({ likes: [{ userId: VIEWER_ID }] }))).toEqual({
      id: row().id,
      author: {
        id: row().author.id,
        username: 'alice',
        displayName: 'Alice',
        avatarUrl: null,
        isPrivate: false,
      },
      content: 'hello',
      createdAt: CREATED_AT.toISOString(),
      editedAt: null,
      deleted: false,
      parentId: null,
      likeCount: 3,
      replyCount: 2,
      likedByMe: true,
    });
  });

  test('blanks the content of a tombstone but keeps editedAt', () => {
    const editedAt = new Date('2026-12-02T10:00:00.000Z');

    const dto = toPostDTO(row({ deletedAt: new Date(), editedAt }));

    expect(dto).toMatchObject({
      deleted: true,
      content: '',
      editedAt: editedAt.toISOString(),
    });
  });
});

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
});
