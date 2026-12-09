import { describe, expect, test } from 'vitest';
import {
  blockBetweenWhere,
  canView,
  isBlockedByViewer,
  profilePageWhere,
  visibilitySelect,
  visibleProfileWhere,
  visibleUserWhere,
  type VisibilitySubject,
} from './visibility.js';

const VIEWER_ID = '0d6f5c1e-0000-4000-8000-00000000000a';
const OTHER_ID = '0d6f5c1e-0000-4000-8000-00000000000b';

function subject(overrides: Partial<VisibilitySubject> = {}): VisibilitySubject {
  return {
    id: OTHER_ID,
    deactivatedAt: null,
    isPrivate: false,
    followers: [],
    blocking: [],
    blockedBy: [],
    ...overrides,
  };
}

const VIEWER_FOLLOW = [{ followerId: VIEWER_ID }];
/** The subject blocks the viewer. */
const BLOCKS_VIEWER = [{ blockedId: VIEWER_ID }];
/** The viewer blocks the subject. */
const BLOCKED_BY_VIEWER = [{ blockerId: VIEWER_ID }];

const NOT_BLOCKED = {
  blocking: { none: { blockedId: VIEWER_ID } },
  blockedBy: { none: { blockerId: VIEWER_ID } },
};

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

  test('hides a user who blocks the viewer', () => {
    expect(canView(VIEWER_ID, subject({ blocking: BLOCKS_VIEWER }))).toBe(false);
  });

  test('hides a user the viewer blocks', () => {
    expect(canView(VIEWER_ID, subject({ blockedBy: BLOCKED_BY_VIEWER }))).toBe(false);
  });

  test('hides a blocked pair even when the viewer follows', () => {
    const user = subject({ followers: VIEWER_FOLLOW, blocking: BLOCKS_VIEWER });

    expect(canView(VIEWER_ID, user)).toBe(false);
  });
});

describe('isBlockedByViewer', () => {
  test('is true when the viewer blocks the user', () => {
    expect(isBlockedByViewer(subject({ blockedBy: BLOCKED_BY_VIEWER }))).toBe(true);
  });

  test('is false when only the user blocks the viewer', () => {
    expect(isBlockedByViewer(subject({ blocking: BLOCKS_VIEWER }))).toBe(false);
  });
});

describe('visibilitySelect', () => {
  test('selects the columns canView reads and only the viewer’s follow', () => {
    expect(visibilitySelect(VIEWER_ID)).toEqual({
      id: true,
      deactivatedAt: true,
      isPrivate: true,
      followers: { where: { followerId: VIEWER_ID }, select: { followerId: true }, take: 1 },
      blocking: { where: { blockedId: VIEWER_ID }, select: { blockedId: true }, take: 1 },
      blockedBy: { where: { blockerId: VIEWER_ID }, select: { blockerId: true }, take: 1 },
    });
  });
});

describe('visibleUserWhere', () => {
  test('matches active, unblocked users who are public, the viewer, or followed by them', () => {
    expect(visibleUserWhere(VIEWER_ID)).toEqual({
      deactivatedAt: null,
      ...NOT_BLOCKED,
      OR: [
        { isPrivate: false },
        { id: VIEWER_ID },
        { followers: { some: { followerId: VIEWER_ID } } },
      ],
    });
  });
});

describe('visibleProfileWhere', () => {
  test('matches active users with no block either way, private ones included', () => {
    expect(visibleProfileWhere(VIEWER_ID)).toEqual({ deactivatedAt: null, ...NOT_BLOCKED });
  });
});

describe('profilePageWhere', () => {
  test('matches active users who do not block the viewer, keeping the viewer’s own blocks', () => {
    expect(profilePageWhere(VIEWER_ID)).toEqual({
      deactivatedAt: null,
      blocking: { none: { blockedId: VIEWER_ID } },
    });
  });
});

describe('blockBetweenWhere', () => {
  test('matches a block in either direction', () => {
    expect(blockBetweenWhere(VIEWER_ID, OTHER_ID)).toEqual({
      OR: [
        { blockerId: VIEWER_ID, blockedId: OTHER_ID },
        { blockerId: OTHER_ID, blockedId: VIEWER_ID },
      ],
    });
  });
});
