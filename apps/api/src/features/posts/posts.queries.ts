import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { livePostWhere, visibleUserWhere } from '../../core/visibility.js';
import type { Prisma } from '../../generated/prisma/client.js';

/**
 * How many levels of deleted replies to look through for a live one. A deeper chain of deleted
 * posts drops out of direct fetches and reply lists, though it still shows as tombstone ancestors.
 */
const TOMBSTONE_LOOKAHEAD_DEPTH = 3;

function shownWithin(depth: number): Prisma.PostWhereInput {
  if (depth === 0) return { deletedAt: null };
  return { OR: [{ deletedAt: null }, { replies: { some: shownWithin(depth - 1) } }] };
}

/**
 * A deleted post only stays in a thread (as a tombstone) while something live sits under it
 * (spec 5.2). Once its replies are deleted too, it disappears.
 */
export const SHOWN_IN_THREAD_WHERE: Prisma.PostWhereInput = Object.freeze(
  shownWithin(TOMBSTONE_LOOKAHEAD_DEPTH),
);

/** Posts `viewerId` can open directly: a visible author, and live or a tombstone. */
export function fetchablePostWhere(viewerId: string): Prisma.PostWhereInput {
  return { author: visibleUserWhere(viewerId), ...SHOWN_IN_THREAD_WHERE };
}

export function postNotFound(): AppError {
  return new AppError('NOT_FOUND', 'Post not found');
}

/** 404 unless the post is live and visible; 403 unless `viewerId` wrote it. */
export async function assertOwnLivePost(viewerId: string, postId: string): Promise<void> {
  const post = await prisma.post.findFirst({
    where: { id: postId, ...livePostWhere(viewerId) },
    select: { authorId: true },
  });
  if (!post) throw postNotFound();
  if (post.authorId !== viewerId) {
    throw new AppError('FORBIDDEN', 'You can only change your own posts');
  }
}

/** The write guard that `assertOwnLivePost` checked, so a concurrent delete still wins. */
export function ownLivePostWhere(viewerId: string, postId: string) {
  return { id: postId, authorId: viewerId, deletedAt: null };
}
