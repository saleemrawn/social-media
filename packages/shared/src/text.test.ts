import { describe, expect, test } from 'vitest';
import { codePointLength } from './text.js';

describe('codePointLength', () => {
  test('counts ASCII characters one each', () => {
    expect(codePointLength('hello')).toBe(5);
  });

  test('counts an astral emoji as one code point, not two UTF-16 units', () => {
    expect('😀'.length).toBe(2);
    expect(codePointLength('😀')).toBe(1);
  });

  test('returns 0 for an empty string', () => {
    expect(codePointLength('')).toBe(0);
  });
});
