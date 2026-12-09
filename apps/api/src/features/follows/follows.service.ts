import type { FollowResponse } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { findProfileUser } from '../users/index.js';

/**
 * POST /users/:username/follow (spec 5.4): a public account is followed at once, a private one
 * gets a follow request. Repeating either is a no-op that reports the current state.
 */
export async function followUser(viewerId: string, username: string): Promise<FollowResponse> {
  const target = await findProfileUser(viewerId, username);
  if (target.id === viewerId) throw new AppError('FORBIDDEN', 'You cannot follow yourself');

  const pair = { followerId: viewerId, followingId: target.id };
  const request = { requesterId: viewerId, targetId: target.id };
  const existing = await prisma.follow.findUnique({
    where: { followerId_followingId: pair },
    select: { followerId: true },
  });
  if (existing) return { state: 'following' };

  if (target.isPrivate) {
    await prisma.followRequest.createMany({ data: [request], skipDuplicates: true });
    // Build step A5: a FOLLOW_REQUEST notification when a request was created.
    return { state: 'requested' };
  }
  // A request left over from when the account was private is settled by the follow itself.
  await prisma.$transaction([
    prisma.follow.createMany({ data: [pair], skipDuplicates: true }),
    prisma.followRequest.deleteMany({ where: request }),
  ]);
  // Build step A5: a FOLLOW notification when a follow was created.
  return { state: 'following' };
}

/** DELETE /users/:username/follow: unfollows, or cancels a pending request. Idempotent. */
export async function unfollowUser(viewerId: string, username: string): Promise<void> {
  const target = await findProfileUser(viewerId, username);
  await prisma.$transaction([
    prisma.follow.deleteMany({ where: { followerId: viewerId, followingId: target.id } }),
    prisma.followRequest.deleteMany({ where: { requesterId: viewerId, targetId: target.id } }),
  ]);
  // Build step A5: remove the FOLLOW / FOLLOW_REQUEST notification (spec 5.7).
}
