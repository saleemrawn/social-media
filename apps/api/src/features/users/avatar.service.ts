import type { CurrentUser } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { CURRENT_USER_SELECT, toCurrentUser } from '../../core/userDto.js';
import { processAvatar, removeAvatarFile, saveAvatar } from './avatar.js';

/**
 * Points the user at `next` and returns the path it replaced. The row lock makes concurrent
 * changes queue up, so each one sees, and later deletes, the file the previous one stored.
 */
function swapAvatarPath(userId: string, next: string | null) {
  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<{ avatarPath: string | null }[]>`
      SELECT "avatarPath" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`;
    const user = await tx.user.update({
      where: { id: userId },
      data: { avatarPath: next },
      select: CURRENT_USER_SELECT,
    });
    return { previous: locked?.avatarPath ?? null, user };
  });
}

/** PUT /me/avatar: stores the processed image and deletes the one it replaces (spec section 9). */
export async function setAvatar(userId: string, upload: Buffer): Promise<CurrentUser> {
  const avatarPath = await saveAvatar(userId, await processAvatar(upload));
  let swapped: Awaited<ReturnType<typeof swapAvatarPath>>;
  try {
    swapped = await swapAvatarPath(userId, avatarPath);
  } catch (error) {
    await removeAvatarFile(avatarPath);
    throw error;
  }
  if (swapped.previous) await removeAvatarFile(swapped.previous);
  return toCurrentUser(swapped.user);
}

/** DELETE /me/avatar: the client falls back to initials. */
export async function removeAvatar(userId: string): Promise<void> {
  const { previous } = await swapAvatarPath(userId, null);
  if (previous) await removeAvatarFile(previous);
}
