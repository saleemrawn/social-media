import { describe, expect, test } from 'vitest';
import { POST_MAX_LENGTH, validatePostContent } from './posts.js';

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
