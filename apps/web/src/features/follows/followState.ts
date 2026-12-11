import type { Relationship } from '@odin/shared';

/** Where the viewer stands with someone they might follow (spec 5.4). */
export type FollowStatus = 'none' | 'requested' | 'following';

/** What a follow action changes: the viewer's status and the target's follower count. */
export interface FollowSnapshot {
  status: FollowStatus;
  followerCount: number;
}

export function followStatusOf({ following, requested }: Relationship): FollowStatus {
  if (following) return 'following';
  return requested ? 'requested' : 'none';
}

/**
 * The snapshot after moving to `next`. Only a follow counts as a follower, so the count moves
 * when the viewer starts or stops following, never for a request.
 */
export function withFollowStatus(snapshot: FollowSnapshot, next: FollowStatus): FollowSnapshot {
  const wasFollowing = snapshot.status === 'following';
  const isFollowing = next === 'following';
  const delta = Number(isFollowing) - Number(wasFollowing);
  return { status: next, followerCount: Math.max(0, snapshot.followerCount + delta) };
}

/** What a click moves to: a follow (a request for a private account), or undoing either. */
export function toggledFollowStatus(status: FollowStatus, isPrivate: boolean): FollowStatus {
  if (status !== 'none') return 'none';
  return isPrivate ? 'requested' : 'following';
}
