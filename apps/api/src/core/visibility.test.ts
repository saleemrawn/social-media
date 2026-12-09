import { describe, expect, test } from 'vitest';
import { canView, visibleProfileWhere, visibleUserWhere } from './visibility.js';

const VIEWER_ID = '0d6f5c1e-0000-4000-8000-00000000000a';

describe('canView', () => {
  test('allows an active user', () => {
    expect(canView(VIEWER_ID, { deactivatedAt: null })).toBe(true);
  });

  test('hides a deactivated user', () => {
    expect(canView(VIEWER_ID, { deactivatedAt: new Date() })).toBe(false);
  });
});

describe('visibleUserWhere', () => {
  test('matches only active users', () => {
    expect(visibleUserWhere(VIEWER_ID)).toEqual({ deactivatedAt: null });
  });
});

describe('visibleProfileWhere', () => {
  test('matches only active users', () => {
    expect(visibleProfileWhere(VIEWER_ID)).toEqual({ deactivatedAt: null });
  });
});
