import type { Paginated, UserSummary } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { keysetOrderBy, keysetWhere, type PageQuery } from '../../core/pagination.js';
import { USER_SUMMARY_SELECT, toUserPage } from '../../core/userDto.js';
import { findProfileUser } from '../../core/userLookup.js';
import { profilePageWhere } from '../../core/visibility.js';
import { removeFollowsBetween } from '../follows/index.js';

/**
 * Blocking (spec 5.5). The target is looked up like a profile page: a user who blocks the viewer
 * is a 404 here too, so these endpoints never reveal a block against the viewer.
 */

/**
 * POST /users/:username/block: idempotent and silent (no notification). Follows and pending
 * requests between the two go in the same transaction.
 */
export async function blockUser(viewerId: string, username: string): Promise<void> {
  const target = await findProfileUser(viewerId, username);
  if (target.id === viewerId) throw new AppError('FORBIDDEN', 'You cannot block yourself');
  await prisma.$transaction(async (tx) => {
    await tx.block.createMany({
      data: [{ blockerId: viewerId, blockedId: target.id }],
      skipDuplicates: true,
    });
    await removeFollowsBetween(tx, viewerId, target.id);
  });
}

/** DELETE /users/:username/block: idempotent. Follows removed by the block stay removed. */
export async function unblockUser(viewerId: string, username: string): Promise<void> {
  const target = await findProfileUser(viewerId, username);
  await prisma.block.deleteMany({ where: { blockerId: viewerId, blockedId: target.id } });
}

/**
 * GET /me/blocks: newest block first. It lists the users whose profile page the viewer can open,
 * the same ones unblock accepts, so deactivated users drop out. `Block` has no id, so ties on
 * `createdAt` break on `blockedId`.
 */
export async function listBlocks(
  viewerId: string,
  { cursor, limit }: PageQuery,
): Promise<Paginated<UserSummary>> {
  const rows = await prisma.block.findMany({
    where: {
      blockerId: viewerId,
      blocked: profilePageWhere(viewerId),
      ...keysetWhere(cursor, 'desc', 'blockedId'),
    },
    orderBy: keysetOrderBy('desc', 'blockedId'),
    take: limit + 1,
    select: { createdAt: true, blocked: { select: USER_SUMMARY_SELECT } },
  });
  return toUserPage(
    rows.map((row) => ({ createdAt: row.createdAt, user: row.blocked })),
    limit,
  );
}
