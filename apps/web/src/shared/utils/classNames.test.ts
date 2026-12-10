import { describe, expect, test } from 'vitest';
import { classNames } from './classNames';

describe('classNames', () => {
  test('joins truthy class names with single spaces', () => {
    expect(classNames('a', false, 'b', null, undefined, '', 'c')).toBe('a b c');
  });

  test('returns an empty string when nothing is truthy', () => {
    expect(classNames(false, null, undefined)).toBe('');
  });
});
