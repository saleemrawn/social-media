import { normalizeUsername } from '@odin/shared';
import { param } from 'express-validator';
import type { Prisma } from '../generated/prisma/client.js';
import { prisma } from './db.js';
import { AppError } from './errors.js';
import { CURRENT_USER_SELECT, type CurrentUserSource } from './userDto.js';
import {
  canView,
  isBlockedByViewer,
  profilePageWhere,
  visibilitySelect,
  type VisibilitySubject,
} from './visibility.js';

/**
 * Looking a user up by `:username` for a viewer. Several features act on a user named in the URL
 * (profiles, follows, likes), so the lookup and its visibility checks live here, not in one of
 * them: that keeps the features free of import cycles.
 */

/** Enough of a user for features to act on (follow, list) and to check visibility. */
export type ProfileUser = VisibilitySubject;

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

/**
 * The user named `username`, if `viewerId` may open their profile page (spec 5.1, 5.5). A user who
 * blocks the viewer is not found; one the viewer blocks is, so the page can offer to unblock.
 */
export function profileWhere(viewerId: string, username: string): Prisma.UserWhereInput {
  return { AND: [{ username }, profilePageWhere(viewerId)] };
}

/** The user behind a profile page the viewer may open (spec 5.1, 5.5), or 404. */
export async function findProfileUser(viewerId: string, username: string): Promise<ProfileUser> {
  const user = await prisma.user.findFirst({
    where: profileWhere(viewerId, username),
    select: visibilitySelect(viewerId),
  });
  if (!user) throw userNotFound();
  return user;
}

/**
 * The user whose content (posts, replies, likes, follow lists) the viewer may see. An unknown or
 * deactivated user, or one who blocks the viewer, is a 404. A user the viewer blocks, or a private
 * account the viewer doesn't follow, is a 403, since its profile header is visible anyway
 * (spec 5.1, 5.5).
 */
export async function findContentUser(viewerId: string, username: string): Promise<ProfileUser> {
  const user = await findProfileUser(viewerId, username);
  if (isBlockedByViewer(user)) throw new AppError('FORBIDDEN', 'You have blocked this account');
  if (!canView(viewerId, user)) throw new AppError('FORBIDDEN', 'This account is private');
  return user;
}

/**
 * The signed-in user an access token names, unless deactivated or deleted (spec section 6). Both
 * `requireAuth` and the socket handshake use it, so they reject the same users.
 */
export async function findActiveUser(userId: string | null): Promise<CurrentUserSource | null> {
  if (!userId) return null;
  return prisma.user.findFirst({
    where: { id: userId, deactivatedAt: null },
    select: CURRENT_USER_SELECT,
  });
}
