import type { Paginated, UserSummary } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { keysetOrderBy, keysetWhere, toPage, type PageQuery } from '../../core/pagination.js';
import { findContentUser } from '../../core/userLookup.js';
import { USER_SUMMARY_SELECT, toUserSummary, type UserSummarySource } from '../../core/userDto.js';
import { visibleUserWhere } from '../../core/visibility.js';

/**
 * Follower and following lists, newest follow first. `Follow` has no id, so ties on `createdAt`
 * break on the listed user's id, which is unique within one list.
 */

interface FollowEntry {
  createdAt: Date;
  user: UserSummarySource;
}

function toUserPage(entries: readonly FollowEntry[], limit: number): Paginated<UserSummary> {
  const rows = entries.map(({ createdAt, user }) => ({ createdAt, id: user.id, user }));
  return toPage(rows, limit, (row) => toUserSummary(row.user));
}

export async function listFollowers(
  viewerId: string,
  username: string,
  { cursor, limit }: PageQuery,
): Promise<Paginated<UserSummary>> {
  const target = await findContentUser(viewerId, username);
  const rows = await prisma.follow.findMany({
    where: {
      followingId: target.id,
      follower: visibleUserWhere(viewerId),
      ...keysetWhere(cursor, 'desc', 'followerId'),
    },
    orderBy: keysetOrderBy('desc', 'followerId'),
    take: limit + 1,
    select: { createdAt: true, follower: { select: USER_SUMMARY_SELECT } },
  });
  return toUserPage(
    rows.map((row) => ({ createdAt: row.createdAt, user: row.follower })),
    limit,
  );
}

export async function listFollowing(
  viewerId: string,
  username: string,
  { cursor, limit }: PageQuery,
): Promise<Paginated<UserSummary>> {
  const target = await findContentUser(viewerId, username);
  const rows = await prisma.follow.findMany({
    where: {
      followerId: target.id,
      following: visibleUserWhere(viewerId),
      ...keysetWhere(cursor, 'desc', 'followingId'),
    },
    orderBy: keysetOrderBy('desc', 'followingId'),
    take: limit + 1,
    select: { createdAt: true, following: { select: USER_SUMMARY_SELECT } },
  });
  return toUserPage(
    rows.map((row) => ({ createdAt: row.createdAt, user: row.following })),
    limit,
  );
}
