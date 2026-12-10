import type { Prisma } from '../generated/prisma/client.js';

/**
 * Who can see whose content (spec 5.1). This is the single definition of the rules; every
 * feature's service filters with `visibleUserWhere` or checks `canView`.
 *
 * A viewer can see a user's content when the user is active, neither has blocked the other, and
 * the user is public, the viewer, or followed by the viewer.
 *
 * On a user U, the `blocking` relation holds U's own blocks (so "U blocks the viewer") and
 * `blockedBy` holds the blocks against U (so "the viewer blocks U").
 */

/** The columns `canView` reads, as seen by `viewerId`: at most the viewer's own rows. */
export function visibilitySelect(viewerId: string) {
  return {
    id: true,
    deactivatedAt: true,
    isPrivate: true,
    followers: { where: { followerId: viewerId }, select: { followerId: true }, take: 1 },
    blocking: { where: { blockedId: viewerId }, select: { blockedId: true }, take: 1 },
    blockedBy: { where: { blockerId: viewerId }, select: { blockerId: true }, take: 1 },
  } satisfies Prisma.UserSelect;
}

export type VisibilitySubject = Prisma.UserGetPayload<{
  select: ReturnType<typeof visibilitySelect>;
}>;

/** Whether the viewer blocks `user`, who must be loaded with `visibilitySelect(viewerId)`. */
export function isBlockedByViewer(user: Pick<VisibilitySubject, 'blockedBy'>): boolean {
  return user.blockedBy.length > 0;
}

/** `user` must be loaded with `visibilitySelect(viewerId)`, for the same viewer. */
export function canView(viewerId: string, user: VisibilitySubject): boolean {
  if (user.deactivatedAt !== null) return false;
  if (user.blocking.length > 0 || isBlockedByViewer(user)) return false;
  return !user.isPrivate || user.id === viewerId || user.followers.length > 0;
}

/** Neither the user nor the viewer has blocked the other (spec 5.1 rule 2). */
function notBlockedWhere(viewerId: string) {
  return {
    blocking: { none: { blockedId: viewerId } },
    blockedBy: { none: { blockerId: viewerId } },
  } satisfies Prisma.UserWhereInput;
}

/**
 * The profile page `viewerId` can open by username (spec 5.5): an active user who doesn't block
 * the viewer. Users the viewer blocks stay reachable, so their page can offer to unblock; a user
 * who blocks the viewer looks just like an unknown one.
 */
export function profilePageWhere(viewerId: string): Prisma.UserWhereInput {
  return { deactivatedAt: null, blocking: notBlockedWhere(viewerId).blocking };
}

/**
 * A Prisma filter matching the users whose profile `viewerId` can see in lists: search, user
 * lists, counts and notification actors. This is wider than `visibleUserWhere`, because a private
 * account stays listed for non-followers (spec 5.1). Deactivated accounts and blocked pairs are
 * hidden entirely.
 */
export function visibleProfileWhere(viewerId: string): Prisma.UserWhereInput {
  return { deactivatedAt: null, ...notBlockedWhere(viewerId) };
}

/**
 * A Prisma filter matching the users whose content `viewerId` can see. Callers nest it under a
 * relation (`author: …`) or inside `AND`, so its `OR` never collides with another one.
 */
export function visibleUserWhere(viewerId: string): Prisma.UserWhereInput {
  return {
    deactivatedAt: null,
    ...notBlockedWhere(viewerId),
    OR: [{ isPrivate: false }, { id: viewerId }, { followers: { some: { followerId: viewerId } } }],
  };
}

/** A block between two users, in either direction. */
export function blockBetweenWhere(userId: string, otherId: string): Prisma.BlockWhereInput {
  return {
    OR: [
      { blockerId: userId, blockedId: otherId },
      { blockerId: otherId, blockedId: userId },
    ],
  };
}

/**
 * Live posts by an author whose content `viewerId` can see: the only posts that can be liked,
 * replied to, edited or subscribed to.
 */
export function livePostWhere(viewerId: string): Prisma.PostWhereInput {
  return { author: visibleUserWhere(viewerId), deletedAt: null };
}
