import type { Prisma } from '../generated/prisma/client.js';

/**
 * Who can see whose content (spec 5.1). This is the single definition of the rules; every
 * feature's service filters with `visibleUserWhere` or checks `canView`.
 *
 * A viewer can see a user's content when the user is active, and is public, the viewer, or
 * followed by the viewer. Step A9 adds blocks.
 */

/** The columns `canView` reads, as seen by `viewerId`: at most the viewer's own follow row. */
export function visibilitySelect(viewerId: string) {
  return {
    id: true,
    deactivatedAt: true,
    isPrivate: true,
    followers: { where: { followerId: viewerId }, select: { followerId: true }, take: 1 },
  } satisfies Prisma.UserSelect;
}

export type VisibilitySubject = Prisma.UserGetPayload<{
  select: ReturnType<typeof visibilitySelect>;
}>;

/** `user` must be loaded with `visibilitySelect(viewerId)`, for the same viewer. */
export function canView(viewerId: string, user: VisibilitySubject): boolean {
  if (user.deactivatedAt !== null) return false;
  return !user.isPrivate || user.id === viewerId || user.followers.length > 0;
}

/**
 * A Prisma filter matching the users whose profile header `viewerId` can see. This is wider than
 * `visibleUserWhere`: a private account's header stays visible to non-followers (spec 5.1), and so
 * do its entries in user lists and counts. Deactivated accounts (and, from step A9, blocked pairs)
 * are hidden entirely.
 */
export function visibleProfileWhere(_viewerId: string): Prisma.UserWhereInput {
  return { deactivatedAt: null };
}

/**
 * A Prisma filter matching the users whose content `viewerId` can see. Callers nest it under a
 * relation (`author: …`) or inside `AND`, so its `OR` never collides with another one.
 */
export function visibleUserWhere(viewerId: string): Prisma.UserWhereInput {
  return {
    deactivatedAt: null,
    OR: [{ isPrivate: false }, { id: viewerId }, { followers: { some: { followerId: viewerId } } }],
  };
}
