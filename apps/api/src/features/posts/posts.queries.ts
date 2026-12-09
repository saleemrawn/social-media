import { AppError } from '../../core/errors.js';
import { visibleUserWhere } from '../../core/visibility.js';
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

/** Live posts by a visible author: the only ones that can be replied to or edited. */
export function livePostWhere(viewerId: string): Prisma.PostWhereInput {
  return { author: visibleUserWhere(viewerId), deletedAt: null };
}

export function postNotFound(): AppError {
  return new AppError('NOT_FOUND', 'Post not found');
}
