import { describe, expect, test } from 'vitest';
import { aProfile } from '@/test/fixtures';
import { blockedProfile, unblockedProfile } from './blockState';

describe('blockedProfile', () => {
  test('marks the user blocked and drops every follow and request between the two', () => {
    const profile = aProfile({ relationship: { following: true, followedBy: true } });

    expect(blockedProfile(profile).relationship).toEqual({
      following: false,
      followedBy: false,
      requested: false,
      blocking: true,
    });
  });

  test('drops the viewer from the accounts they follow when they followed the viewer', () => {
    const profile = aProfile({ followingCount: 5, relationship: { followedBy: true } });

    expect(blockedProfile(profile).followingCount).toBe(4);
  });

  test('keeps the following count when they did not follow the viewer', () => {
    const profile = aProfile({ followingCount: 5, relationship: { requested: true } });

    expect(blockedProfile(profile).followingCount).toBe(5);
  });

  test('never counts below zero', () => {
    const profile = aProfile({ followingCount: 0, relationship: { followedBy: true } });

    expect(blockedProfile(profile).followingCount).toBe(0);
  });

  test('leaves the original profile untouched', () => {
    const profile = aProfile({ relationship: { following: true, followedBy: true } });
    const copy = structuredClone(profile);

    blockedProfile(profile);

    expect(profile).toEqual(copy);
  });
});

describe('unblockedProfile', () => {
  test('clears the block without restoring follows', () => {
    const profile = blockedProfile(aProfile({ relationship: { following: true } }));

    expect(unblockedProfile(profile).relationship).toEqual({
      following: false,
      followedBy: false,
      requested: false,
      blocking: false,
    });
  });

  test('leaves the original profile untouched', () => {
    const profile = aProfile({ relationship: { blocking: true } });

    unblockedProfile(profile);

    expect(profile.relationship.blocking).toBe(true);
  });
});
