import type {
  ChangeUsernameRequest,
  CurrentUser,
  DeactivateRequest,
  Me,
  UpdateMeRequest,
} from '@odin/shared';
import { isUniqueViolation, prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { disconnectUser } from '../../core/realtime/index.js';
import { CURRENT_USER_SELECT, toCurrentUser } from '../../core/userDto.js';
import { assertCurrentPassword, revokeAllRefreshTokens } from '../auth/index.js';
import { acceptAllFollowRequests } from '../follows/index.js';
import { publishNotifications } from '../notifications/index.js';
import { ME_SELECT, toMe } from './users.mapper.js';

const USERNAME_TAKEN_MESSAGE = 'That username is taken';

function usernameTaken(): AppError {
  return new AppError('CONFLICT', USERNAME_TAKEN_MESSAGE, [
    { field: 'username', message: USERNAME_TAKEN_MESSAGE },
  ]);
}

/** GET /me. Users are never hard-deleted and `requireAuth` has just loaded this one. */
export async function getMe(userId: string): Promise<Me> {
  return toMe(await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: ME_SELECT }));
}

/**
 * PATCH /me: applies whichever settings were sent. Going public accepts every pending follow
 * request in the same transaction (spec 5.4), so no request outlives the switch. The requesters'
 * FOLLOW_ACCEPTED notifications are pushed once it has committed.
 */
export async function updateMe(userId: string, changes: UpdateMeRequest): Promise<Me> {
  const { row, accepted } = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: userId },
      data: changes,
      select: ME_SELECT,
    });
    const notifications =
      changes.isPrivate === false ? await acceptAllFollowRequests(tx, userId) : [];
    return { row: updated, accepted: notifications };
  });
  await publishNotifications(accepted);
  return toMe(row);
}

/**
 * PATCH /me/username (spec 5.8). The unique index decides whether the name is free, so a
 * deactivated account's name stays reserved and a concurrent claim can't slip through. The old
 * name is free as soon as this commits. Sending the current name changes nothing.
 */
export async function changeUsername(
  userId: string,
  { username, currentPassword }: ChangeUsernameRequest,
): Promise<CurrentUser> {
  await assertCurrentPassword(userId, currentPassword);
  try {
    const row = await prisma.user.update({
      where: { id: userId },
      data: { username },
      select: CURRENT_USER_SELECT,
    });
    return toCurrentUser(row);
  } catch (error) {
    if (isUniqueViolation(error)) throw usernameTaken();
    throw error;
  }
}

/**
 * POST /me/deactivate (spec 5.8): hides the account and everything in it (5.1) and signs it out
 * everywhere. Nothing is deleted and the username stays reserved. `requireAuth` turns away the
 * access token from now on, and open sockets are closed once this commits, since the handshake
 * only checks the account on connect.
 */
export async function deactivate(
  userId: string,
  { currentPassword }: DeactivateRequest,
): Promise<void> {
  await assertCurrentPassword(userId, currentPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { deactivatedAt: new Date() } });
    await revokeAllRefreshTokens(tx, userId);
  });
  disconnectUser(userId);
}
