import { describe, expect, test } from 'vitest';
import { toLikeResponse, toPostDTO, type PostRow } from './postDto.js';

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
      images: [],
      likeCount: 3,
      replyCount: 2,
      likedByMe: true,
    });
  });

  test('maps the images to their public URLs, in the order selected', () => {
    const images = [
      { id: 'i1', key: 'posts/u1-aaaa.webp', width: 800, height: 600, alt: 'A cat' },
      { id: 'i2', key: 'posts/u1-bbbb.webp', width: 600, height: 800, alt: '' },
    ];

    expect(toPostDTO(row({ images })).images).toEqual([
      { id: 'i1', url: '/uploads/posts/u1-aaaa.webp', width: 800, height: 600, alt: 'A cat' },
      { id: 'i2', url: '/uploads/posts/u1-bbbb.webp', width: 600, height: 800, alt: '' },
    ]);
  });

  test('gives a tombstone no images', () => {
    const images = [{ id: 'i1', key: 'posts/u1-aaaa.webp', width: 800, height: 600, alt: '' }];

    expect(toPostDTO(row({ images, deletedAt: new Date() })).images).toEqual([]);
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

describe('toLikeResponse', () => {
  test('reports the count and whether the viewer liked it', () => {
    const state = { likes: [{ userId: VIEWER_ID }], _count: { likes: 4 } };

    expect(toLikeResponse(state)).toEqual({ likeCount: 4, likedByMe: true });
  });

  test('reports likedByMe false when the viewer has no like row', () => {
    expect(toLikeResponse({ likes: [], _count: { likes: 0 } })).toEqual({
      likeCount: 0,
      likedByMe: false,
    });
  });
});
