import type { Me, UpdateMeRequest } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { acceptAllFollowRequests } from '../follows/index.js';
import { publishNotifications } from '../notifications/index.js';
import { ME_SELECT, toMe } from './users.mapper.js';

/** GET /me. Users are never hard-deleted and `requireAuth` has just loaded this one. */
export async function getMe(userId: string): Promise<Me> {
  return toMe(await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: ME_SELECT }));
}

/**
 * PATCH /me: applies whichever settings were sent. Going public accepts every pending follow
 * request in the same transaction (spec 5.4), so no request outlives the switch. The requesters'
 * FOLLOW_ACCEPTED notifications are pushed once it has committed.
 */
export async function updateMe(userId: string, changes: UpdateMeRequest): Promise<Me> {
  const { row, accepted } = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: userId },
      data: changes,
      select: ME_SELECT,
    });
    const notifications =
      changes.isPrivate === false ? await acceptAllFollowRequests(tx, userId) : [];
    return { row: updated, accepted: notifications };
  });
  await publishNotifications(accepted);
  return toMe(row);
}
