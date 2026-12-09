import type { FollowResponse } from '@odin/shared';
import { prisma, type Db } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { findProfileUser } from '../../core/userLookup.js';
import { isBlockedByViewer } from '../../core/visibility.js';
import {
  createNotification,
  publishNotifications,
  removeNotifications,
} from '../notifications/index.js';

/**
 * POST /users/:username/follow (spec 5.4): a public account is followed at once, a private one
 * gets a follow request. Repeating either is a no-op that reports the current state.
 */
export async function followUser(viewerId: string, username: string): Promise<FollowResponse> {
  const target = await findProfileUser(viewerId, username);
  if (target.id === viewerId) throw new AppError('FORBIDDEN', 'You cannot follow yourself');
  // A user who blocks the viewer is already a 404 from the lookup (spec 5.5).
  if (isBlockedByViewer(target)) {
    throw new AppError('FORBIDDEN', 'Unblock this account to follow it');
  }

  const pair = { followerId: viewerId, followingId: target.id };
  const request = { requesterId: viewerId, targetId: target.id };
  const existing = await prisma.follow.findUnique({
    where: { followerId_followingId: pair },
    select: { followerId: true },
  });
  if (existing) return { state: 'following' };

  const event = { actorId: viewerId, recipientId: target.id };
  if (target.isPrivate) {
    const notification = await prisma.$transaction(async (tx) => {
      const { count } = await tx.followRequest.createMany({
        data: [request],
        skipDuplicates: true,
      });
      // Only a new request notifies, so repeating the call never duplicates the notification.
      return count > 0 ? createNotification(tx, { type: 'FOLLOW_REQUEST', ...event }) : null;
    });
    await publishNotifications([notification]);
    return { state: 'requested' };
  }
  const notification = await prisma.$transaction(async (tx) => {
    const { count } = await tx.follow.createMany({ data: [pair], skipDuplicates: true });
    // A request left over from when the account was private is settled by the follow itself.
    await tx.followRequest.deleteMany({ where: request });
    await removeNotifications(tx, { types: ['FOLLOW_REQUEST'], ...event });
    return count > 0 ? createNotification(tx, { type: 'FOLLOW', ...event }) : null;
  });
  await publishNotifications([notification]);
  return { state: 'following' };
}

/** Removes one user's follow of, or pending request to, another, with its notification. */
async function removeFollow(db: Db, followerId: string, followingId: string): Promise<void> {
  await db.follow.deleteMany({ where: { followerId, followingId } });
  await db.followRequest.deleteMany({ where: { requesterId: followerId, targetId: followingId } });
  await removeNotifications(db, {
    types: ['FOLLOW', 'FOLLOW_REQUEST'],
    actorId: followerId,
    recipientId: followingId,
  });
}

/**
 * DELETE /users/:username/follow: unfollows, or cancels a pending request, and takes back its
 * notification (spec 5.7). Idempotent.
 */
export async function unfollowUser(viewerId: string, username: string): Promise<void> {
  const target = await findProfileUser(viewerId, username);
  await prisma.$transaction((tx) => removeFollow(tx, viewerId, target.id));
}

/**
 * Removes follows and pending requests in both directions, as if each side had unfollowed the
 * other (spec 5.5: blocking). It runs in the caller's transaction.
 */
export async function removeFollowsBetween(db: Db, userId: string, otherId: string): Promise<void> {
  await removeFollow(db, userId, otherId);
  await removeFollow(db, otherId, userId);
}
