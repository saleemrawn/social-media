import type { Me, UpdateMeRequest } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { ME_SELECT, toMe } from './users.mapper.js';

/** GET /me. Users are never hard-deleted and `requireAuth` has just loaded this one. */
export async function getMe(userId: string): Promise<Me> {
  return toMe(await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: ME_SELECT }));
}

/**
 * PATCH /me: applies whichever settings were sent. Step A8 auto-accepts pending follow requests
 * here, in the same transaction, when `isPrivate` turns false.
 */
export async function updateMe(userId: string, changes: UpdateMeRequest): Promise<Me> {
  return toMe(
    await prisma.user.update({ where: { id: userId }, data: changes, select: ME_SELECT }),
  );
}
