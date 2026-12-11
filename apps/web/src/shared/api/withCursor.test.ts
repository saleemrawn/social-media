import { describe, expect, test } from 'vitest';
import { withCursor } from './withCursor';

describe('withCursor', () => {
  test('leaves the path alone for the first page', () => {
    expect(withCursor('/feed', null)).toBe('/feed');
  });

  test('adds the cursor as an encoded query parameter', () => {
    expect(withCursor('/feed', 'a+b/c=')).toBe('/feed?cursor=a%2Bb%2Fc%3D');
  });
});
