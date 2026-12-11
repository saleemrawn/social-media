import { describe, expect, test } from 'vitest';
import { plural } from './plural';

describe('plural', () => {
  test('uses the singular form for one', () => {
    expect(plural(1, 'post')).toBe('1 post');
  });

  test('adds an "s" for any other count', () => {
    expect(plural(0, 'like')).toBe('0 likes');
    expect(plural(3, 'like')).toBe('3 likes');
  });

  test('takes an irregular plural form', () => {
    expect(plural(2, 'reply', 'replies')).toBe('2 replies');
  });
});
