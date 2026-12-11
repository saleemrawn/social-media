import type { LikeResponse } from '@odin/shared';

/** A post's like state as the viewer sees it: the same shape the like endpoints answer. */
export type LikeSnapshot = LikeResponse;

/** What a click moves to: a like adds the viewer to the count, an unlike takes them out. */
export function toggledLike({ likeCount, likedByMe }: LikeSnapshot): LikeSnapshot {
  const delta = likedByMe ? -1 : 1;
  return { likeCount: Math.max(0, likeCount + delta), likedByMe: !likedByMe };
}
