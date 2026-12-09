import type { Prisma, User } from '../generated/prisma/client.js';

/**
 * Who can see whose content (spec 5.1). This is the single definition of the rules; every
 * feature's service filters with `visibleUserWhere` or checks `canView`.
 *
 * Build step 3 covers deactivated users only. Step 6 adds blocks and private accounts, which is
 * why both helpers already take the viewer.
 */
export type VisibilitySubject = Pick<User, 'deactivatedAt'>;

export function canView(_viewerId: string, user: VisibilitySubject): boolean {
  return user.deactivatedAt === null;
}

/** A Prisma filter matching the users whose content `viewerId` can see. */
export function visibleUserWhere(_viewerId: string): Prisma.UserWhereInput {
  return { deactivatedAt: null };
}
