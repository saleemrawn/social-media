import { describe, expect, test } from 'vitest';
import {
  canView,
  visibilitySelect,
  visibleProfileWhere,
  visibleUserWhere,
  type VisibilitySubject,
} from './visibility.js';

const VIEWER_ID = '0d6f5c1e-0000-4000-8000-00000000000a';
const OTHER_ID = '0d6f5c1e-0000-4000-8000-00000000000b';

function subject(overrides: Partial<VisibilitySubject> = {}): VisibilitySubject {
  return { id: OTHER_ID, deactivatedAt: null, isPrivate: false, followers: [], ...overrides };
}

const VIEWER_FOLLOW = [{ followerId: VIEWER_ID }];

describe('canView', () => {
  test('allows an active public user', () => {
    expect(canView(VIEWER_ID, subject())).toBe(true);
  });

  test('hides a deactivated user', () => {
    expect(canView(VIEWER_ID, subject({ deactivatedAt: new Date() }))).toBe(false);
  });

  test('hides a deactivated user the viewer follows', () => {
    const user = subject({ deactivatedAt: new Date(), followers: VIEWER_FOLLOW });

    expect(canView(VIEWER_ID, user)).toBe(false);
  });

  test('hides a private user from a non-follower', () => {
    expect(canView(VIEWER_ID, subject({ isPrivate: true }))).toBe(false);
  });

  test('shows a private user to a follower', () => {
    expect(canView(VIEWER_ID, subject({ isPrivate: true, followers: VIEWER_FOLLOW }))).toBe(true);
  });

  test('shows a private user their own content', () => {
    expect(canView(VIEWER_ID, subject({ id: VIEWER_ID, isPrivate: true }))).toBe(true);
  });
});

describe('visibilitySelect', () => {
  test('selects the columns canView reads and only the viewer’s follow', () => {
    expect(visibilitySelect(VIEWER_ID)).toEqual({
      id: true,
      deactivatedAt: true,
      isPrivate: true,
      followers: { where: { followerId: VIEWER_ID }, select: { followerId: true }, take: 1 },
    });
  });
});

describe('visibleUserWhere', () => {
  test('matches active users who are public, the viewer, or followed by the viewer', () => {
    expect(visibleUserWhere(VIEWER_ID)).toEqual({
      deactivatedAt: null,
      OR: [
        { isPrivate: false },
        { id: VIEWER_ID },
        { followers: { some: { followerId: VIEWER_ID } } },
      ],
    });
  });
});

describe('visibleProfileWhere', () => {
  test('matches only active users, private ones included', () => {
    expect(visibleProfileWhere(VIEWER_ID)).toEqual({ deactivatedAt: null });
  });
});
