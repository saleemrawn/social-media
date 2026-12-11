import type { Profile } from '@odin/shared';

/**
 * The profile after the viewer blocks the user (spec 5.5): follows and requests between the
 * two are gone both ways, so a user who followed the viewer follows one account fewer.
 */
export function blockedProfile(profile: Profile): Profile {
  const { followedBy } = profile.relationship;
  return {
    ...profile,
    followingCount: Math.max(0, profile.followingCount - Number(followedBy)),
    relationship: { following: false, followedBy: false, requested: false, blocking: true },
  };
}

/** The profile after an unblock. Follows removed by the block are not restored. */
export function unblockedProfile(profile: Profile): Profile {
  return { ...profile, relationship: { ...profile.relationship, blocking: false } };
}
