import type { Prisma, User } from '../generated/prisma/client.js';

/**
 * Who can see whose content (spec 5.1). This is the single definition of the rules; every
 * feature's service filters with `visibleUserWhere` or checks `canView`.
 *
 * Build step A3 covers deactivated users only. A8 adds private accounts and A9 blocks, which is
 * why both helpers already take the viewer.
 */
export type VisibilitySubject = Pick<User, 'deactivatedAt'>;

export function canView(_viewerId: string, user: VisibilitySubject): boolean {
  return user.deactivatedAt === null;
}

/**
 * A Prisma filter matching the users whose profile header `viewerId` can see. This is wider than
 * `visibleUserWhere`: a private account's header stays visible to non-followers (spec 5.1), while
 * deactivated accounts (and, from step A9, blocked pairs) are hidden entirely.
 */
export function visibleProfileWhere(_viewerId: string): Prisma.UserWhereInput {
  return { deactivatedAt: null };
}

/** A Prisma filter matching the users whose content `viewerId` can see. */
export function visibleUserWhere(_viewerId: string): Prisma.UserWhereInput {
  return { deactivatedAt: null };
}
