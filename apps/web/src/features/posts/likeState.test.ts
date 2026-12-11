import { describe, expect, test } from 'vitest';
import { toggledLike } from './likeState';

describe('toggledLike', () => {
  test('likes a post, adding one to its count', () => {
    expect(toggledLike({ likeCount: 2, likedByMe: false })).toEqual({
      likeCount: 3,
      likedByMe: true,
    });
  });

  test('unlikes a post, taking one from its count', () => {
    expect(toggledLike({ likeCount: 3, likedByMe: true })).toEqual({
      likeCount: 2,
      likedByMe: false,
    });
  });

  test('never takes the count below zero', () => {
    expect(toggledLike({ likeCount: 0, likedByMe: true })).toEqual({
      likeCount: 0,
      likedByMe: false,
    });
  });
});
