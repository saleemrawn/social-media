import { normalizeUsername } from '@odin/shared';
import { param } from 'express-validator';
import type { Prisma, User } from '../generated/prisma/client.js';
import { prisma } from './db.js';
import { AppError } from './errors.js';
import { canView, visibleProfileWhere } from './visibility.js';

/**
 * Looking a user up by `:username` for a viewer. Several features act on a user named in the URL
 * (profiles, follows, likes), so the lookup and its visibility checks live here, not in one of
 * them: that keeps the features free of import cycles.
 */

/** Enough of a user for features to act on (follow, list) and to check visibility. */
export type ProfileUser = Pick<User, 'id' | 'isPrivate' | 'deactivatedAt'>;

const PROFILE_USER_SELECT = Object.freeze({ id: true, isPrivate: true, deactivatedAt: true });

/**
 * `:username`, normalised like stored usernames. There is no format check: a name that can't exist
 * simply isn't found, so the response is the same 404 as for an unknown user.
 */
export function usernameParam() {
  return param('username').customSanitizer((value: string) => normalizeUsername(value));
}

export function userNotFound(): AppError {
  return new AppError('NOT_FOUND', 'User not found');
}

/** The user named `username`, if `viewerId` may see their profile header (spec 5.1). */
export function profileWhere(viewerId: string, username: string): Prisma.UserWhereInput {
  return { AND: [{ username }, visibleProfileWhere(viewerId)] };
}

/** The user behind a profile header the viewer may see (spec 5.1), or 404. */
export async function findProfileUser(viewerId: string, username: string): Promise<ProfileUser> {
  const user = await prisma.user.findFirst({
    where: profileWhere(viewerId, username),
    select: PROFILE_USER_SELECT,
  });
  if (!user) throw userNotFound();
  return user;
}

/**
 * The user whose content (posts, replies, follow lists) the viewer may see, or 404. Step A8 adds
 * private accounts to `canView` and decides the error a non-follower gets.
 */
export async function findContentUser(viewerId: string, username: string): Promise<ProfileUser> {
  const user = await findProfileUser(viewerId, username);
  if (!canView(viewerId, user)) throw userNotFound();
  return user;
}
