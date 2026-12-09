import { describe, expect, test } from 'vitest';
import { FOLLOW_STATES } from './follows.js';

describe('FOLLOW_STATES', () => {
  test('matches the follow response states in the spec', () => {
    expect(FOLLOW_STATES).toEqual(['following', 'requested']);
  });

  test('is frozen', () => {
    expect(Object.isFrozen(FOLLOW_STATES)).toBe(true);
  });
});
