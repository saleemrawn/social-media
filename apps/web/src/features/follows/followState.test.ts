import { describe, expect, test } from 'vitest';
import { followStatusOf, toggledFollowStatus, withFollowStatus } from './followState';

const NO_RELATIONSHIP = { following: false, followedBy: false, requested: false, blocking: false };

describe('followStatusOf', () => {
  test('is "following" when the viewer follows them', () => {
    expect(followStatusOf({ ...NO_RELATIONSHIP, following: true })).toBe('following');
  });

  test('is "requested" when the viewer has a pending request', () => {
    expect(followStatusOf({ ...NO_RELATIONSHIP, requested: true })).toBe('requested');
  });

  test('is "none" otherwise, whether or not they follow the viewer', () => {
    expect(followStatusOf({ ...NO_RELATIONSHIP, followedBy: true })).toBe('none');
  });
});

describe('withFollowStatus', () => {
  test('adds the viewer to the followers when they start following', () => {
    expect(withFollowStatus({ status: 'none', followerCount: 4 }, 'following')).toEqual({
      status: 'following',
      followerCount: 5,
    });
  });

  test('removes the viewer from the followers when they stop following', () => {
    expect(withFollowStatus({ status: 'following', followerCount: 5 }, 'none')).toEqual({
      status: 'none',
      followerCount: 4,
    });
  });

  test('leaves the count alone for a request, which is not a follow yet', () => {
    expect(withFollowStatus({ status: 'none', followerCount: 4 }, 'requested')).toEqual({
      status: 'requested',
      followerCount: 4,
    });
    expect(withFollowStatus({ status: 'requested', followerCount: 4 }, 'none')).toEqual({
      status: 'none',
      followerCount: 4,
    });
  });

  test('moves from an optimistic follow to a request the server made instead', () => {
    expect(withFollowStatus({ status: 'following', followerCount: 5 }, 'requested')).toEqual({
      status: 'requested',
      followerCount: 4,
    });
  });

  test('never counts below zero', () => {
    expect(withFollowStatus({ status: 'following', followerCount: 0 }, 'none').followerCount).toBe(
      0,
    );
  });

  test('returns a new object and leaves the input untouched', () => {
    const before = Object.freeze({ status: 'none' as const, followerCount: 1 });
    const after = withFollowStatus(before, 'none');

    expect(after).not.toBe(before);
    expect(after).toEqual(before);
  });
});

describe('toggledFollowStatus', () => {
  test('follows a public account', () => {
    expect(toggledFollowStatus('none', false)).toBe('following');
  });

  test('requests to follow a private account', () => {
    expect(toggledFollowStatus('none', true)).toBe('requested');
  });

  test('undoes a follow or a request', () => {
    expect(toggledFollowStatus('following', true)).toBe('none');
    expect(toggledFollowStatus('requested', false)).toBe('none');
  });
});
