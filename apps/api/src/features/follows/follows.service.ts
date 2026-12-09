import type { FollowResponse } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { findProfileUser } from '../../core/userLookup.js';
import { createNotification, removeNotifications } from '../notifications/index.js';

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

  const event = { actorId: viewerId, recipientId: target.id };
  if (target.isPrivate) {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.followRequest.createMany({
        data: [request],
        skipDuplicates: true,
      });
      // Only a new request notifies, so repeating the call never duplicates the notification.
      if (count > 0) await createNotification(tx, { type: 'FOLLOW_REQUEST', ...event });
    });
    return { state: 'requested' };
  }
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.follow.createMany({ data: [pair], skipDuplicates: true });
    if (count > 0) await createNotification(tx, { type: 'FOLLOW', ...event });
    // A request left over from when the account was private is settled by the follow itself.
    await tx.followRequest.deleteMany({ where: request });
    await removeNotifications(tx, { types: ['FOLLOW_REQUEST'], ...event });
  });
  return { state: 'following' };
}

/**
 * DELETE /users/:username/follow: unfollows, or cancels a pending request, and takes back its
 * notification (spec 5.7). Idempotent.
 */
export async function unfollowUser(viewerId: string, username: string): Promise<void> {
  const target = await findProfileUser(viewerId, username);
  await prisma.$transaction(async (tx) => {
    await tx.follow.deleteMany({ where: { followerId: viewerId, followingId: target.id } });
    await tx.followRequest.deleteMany({ where: { requesterId: viewerId, targetId: target.id } });
    await removeNotifications(tx, {
      types: ['FOLLOW', 'FOLLOW_REQUEST'],
      actorId: viewerId,
      recipientId: target.id,
    });
  });
}
