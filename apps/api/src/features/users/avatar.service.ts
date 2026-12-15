import type { CurrentUser } from '@odin/shared';
import { prisma } from '../../core/db.js';
import {
  deleteObjectsSafely,
  getStorage,
  newObjectKey,
  WEBP_CONTENT_TYPE,
} from '../../core/storage/index.js';
import { CURRENT_USER_SELECT, toCurrentUser } from '../../core/userDto.js';
import { processAvatar } from './avatar.js';

/**
 * Points the user at `next` and returns the key it replaced. The row lock makes concurrent
 * changes queue up, so each one sees, and later deletes, the object the previous one stored.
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

/** Deletes a replaced or removed avatar once its change has committed (spec section 9). */
async function deleteAvatar(key: string | null): Promise<void> {
  if (key) await deleteObjectsSafely([key]);
}

/** PUT /me/avatar: stores the processed image and deletes the one it replaces (spec section 9). */
export async function setAvatar(userId: string, upload: Buffer): Promise<CurrentUser> {
  const image = await processAvatar(upload);
  const key = newObjectKey('avatars', userId);
  await getStorage().putObject(key, image, WEBP_CONTENT_TYPE);
  let swapped: Awaited<ReturnType<typeof swapAvatarPath>>;
  try {
    swapped = await swapAvatarPath(userId, key);
  } catch (error) {
    await deleteAvatar(key);
    throw error;
  }
  await deleteAvatar(swapped.previous);
  return toCurrentUser(swapped.user);
}

/** DELETE /me/avatar: the client falls back to initials. */
export async function removeAvatar(userId: string): Promise<void> {
  const { previous } = await swapAvatarPath(userId, null);
  await deleteAvatar(previous);
}
