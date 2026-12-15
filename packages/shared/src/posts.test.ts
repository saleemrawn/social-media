import { describe, expect, test } from 'vitest';
import { IMAGE_MIME_TYPES } from './images.js';
import {
  POST_IMAGE_ALT_MAX_LENGTH,
  POST_IMAGE_MAX_BYTES,
  POST_MAX_LENGTH,
  validateImageAlt,
  validatePostContent,
  validatePostImageFile,
} from './posts.js';

describe('validatePostContent', () => {
  test('accepts ordinary content', () => {
    expect(validatePostContent('hello world')).toBeNull();
  });

  test('rejects whitespace-only content', () => {
    expect(validatePostContent(' \n\t ')).toBe('Post cannot be empty');
  });

  test('accepts exactly 280 code points, even when they are emoji', () => {
    expect(validatePostContent('😀'.repeat(POST_MAX_LENGTH))).toBeNull();
  });

  test('rejects 281 code points', () => {
    expect(validatePostContent('a'.repeat(POST_MAX_LENGTH + 1))).toMatch(/280 characters/);
  });

  test('ignores surrounding whitespace when measuring', () => {
    expect(validatePostContent(`  ${'a'.repeat(POST_MAX_LENGTH)}  `)).toBeNull();
  });
});

describe('validatePostContent with images', () => {
  test('accepts empty content when the post has images', () => {
    expect(validatePostContent('  ', { hasImages: true })).toBeNull();
  });

  test('still rejects content over the limit when the post has images', () => {
    expect(validatePostContent('a'.repeat(POST_MAX_LENGTH + 1), { hasImages: true })).toMatch(
      /280 characters/,
    );
  });
});

describe('validatePostImageFile', () => {
  test.each(IMAGE_MIME_TYPES)('accepts a %s image', (type) => {
    expect(validatePostImageFile({ type, size: 1024 })).toBeNull();
  });

  test('rejects another type', () => {
    expect(validatePostImageFile({ type: 'image/gif', size: 1024 })).toBe(
      'Images must be JPEG, PNG or WebP',
    );
  });

  test('accepts exactly the size limit and rejects one byte more', () => {
    expect(validatePostImageFile({ type: 'image/png', size: POST_IMAGE_MAX_BYTES })).toBeNull();
    expect(validatePostImageFile({ type: 'image/png', size: POST_IMAGE_MAX_BYTES + 1 })).toBe(
      'Each image must be at most 5 MB',
    );
  });
});

describe('validateImageAlt', () => {
  test('accepts an empty description', () => {
    expect(validateImageAlt('')).toBeNull();
  });

  test('accepts exactly the limit in code points, after trimming', () => {
    expect(validateImageAlt(` ${'😀'.repeat(POST_IMAGE_ALT_MAX_LENGTH)} `)).toBeNull();
  });

  test('rejects one code point over the limit', () => {
    expect(validateImageAlt('a'.repeat(POST_IMAGE_ALT_MAX_LENGTH + 1))).toBe(
      'Description must be at most 1000 characters',
    );
  });
});
