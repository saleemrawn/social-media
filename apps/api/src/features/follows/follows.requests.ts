import type { Paginated, UserSummary } from '@odin/shared';
import { prisma, type Db } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { keysetOrderBy, keysetWhere, type PageQuery } from '../../core/pagination.js';
import { USER_SUMMARY_SELECT } from '../../core/userDto.js';
import { visibleProfileWhere } from '../../core/visibility.js';
import type { Prisma } from '../../generated/prisma/client.js';
import {
  createNotification,
  removeNotifications,
  retypeNotifications,
} from '../notifications/index.js';
import { toUserPage } from './follows.lists.js';

/**
 * Incoming follow requests (spec 5.4): the target lists, accepts or rejects them, and going public
 * accepts them all. `FollowRequest` has no id, so list ties on `createdAt` break on `requesterId`.
 */

function requestNotFound(): AppError {
  return new AppError('NOT_FOUND', 'Follow request not found');
}

/** GET /me/follow-requests: newest first. Private requesters stay listed; deactivated ones don't. */
export async function listFollowRequests(
  viewerId: string,
  { cursor, limit }: PageQuery,
): Promise<Paginated<UserSummary>> {
  const rows = await prisma.followRequest.findMany({
    where: {
      targetId: viewerId,
      requester: visibleProfileWhere(viewerId),
      ...keysetWhere(cursor, 'desc', 'requesterId'),
    },
    orderBy: keysetOrderBy('desc', 'requesterId'),
    take: limit + 1,
    select: { createdAt: true, requester: { select: USER_SUMMARY_SELECT } },
  });
  return toUserPage(
    rows.map((row) => ({ createdAt: row.createdAt, user: row.requester })),
    limit,
  );
}

/**
 * Turns one pending request into a follow. Deleting the request first means only one caller can
 * settle it, so a repeat or a race never duplicates the follow or its notifications. The target's
 * FOLLOW_REQUEST becomes a FOLLOW in place and the requester gets FOLLOW_ACCEPTED (spec 5.4, 5.7).
 * Returns false when there was no matching request.
 */
async function acceptRequest(
  tx: Db,
  request: Prisma.FollowRequestWhereInput & { requesterId: string; targetId: string },
): Promise<boolean> {
  const { count } = await tx.followRequest.deleteMany({ where: request });
  if (count === 0) return false;

  const { requesterId, targetId } = request;
  await tx.follow.createMany({
    data: [{ followerId: requesterId, followingId: targetId }],
    skipDuplicates: true,
  });
  await retypeNotifications(
    tx,
    { types: ['FOLLOW_REQUEST'], actorId: requesterId, recipientId: targetId },
    'FOLLOW',
  );
  await createNotification(tx, {
    type: 'FOLLOW_ACCEPTED',
    actorId: targetId,
    recipientId: requesterId,
  });
  return true;
}

/** POST /me/follow-requests/:userId/accept: 404 unless a visible user has a pending request. */
export async function acceptFollowRequest(viewerId: string, requesterId: string): Promise<void> {
  const isAccepted = await prisma.$transaction((tx) =>
    acceptRequest(tx, {
      requesterId,
      targetId: viewerId,
      requester: visibleProfileWhere(viewerId),
    }),
  );
  if (!isAccepted) throw requestNotFound();
}

/** DELETE /me/follow-requests/:userId: silent to the requester (spec 5.4) and idempotent. */
export async function rejectFollowRequest(viewerId: string, requesterId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.followRequest.deleteMany({ where: { requesterId, targetId: viewerId } });
    await removeNotifications(tx, {
      types: ['FOLLOW_REQUEST'],
      actorId: requesterId,
      recipientId: viewerId,
    });
  });
}

/**
 * Accepts every pending request to `targetId`, when the account goes public (spec 5.4). It runs in
 * the caller's transaction, so the switch and the follows commit together.
 */
export async function acceptAllFollowRequests(tx: Db, targetId: string): Promise<void> {
  const requests = await tx.followRequest.findMany({
    where: { targetId },
    select: { requesterId: true },
  });
  for (const { requesterId } of requests) {
    await acceptRequest(tx, { requesterId, targetId });
  }
}
