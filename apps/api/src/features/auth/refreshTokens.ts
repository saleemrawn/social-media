import { randomUUID } from 'node:crypto';
import { config } from '../../core/config.js';
import { prisma, type Db } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import type { User } from '../../generated/prisma/client.js';
import { generateOpaqueToken, hashOpaqueToken } from './opaqueToken.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface IssuedRefreshToken {
  readonly id: string;
  readonly token: string;
}

export interface RotatedRefreshToken {
  readonly token: string;
  readonly user: User;
}

/** Thrown inside the rotation transaction when another request revoked the token first. */
class RotationRaceLost extends Error {}

export function invalidSession(): AppError {
  return new AppError('UNAUTHORIZED', 'Your session has expired. Please sign in again.');
}

function refreshExpiry(): Date {
  return new Date(Date.now() + config.refreshTokenTtlDays * MS_PER_DAY);
}

/** Stores the hash of a new refresh token. Omit `familyId` to start a new family (a new sign-in). */
export async function issueRefreshToken(
  db: Db,
  userId: string,
  familyId: string = randomUUID(),
): Promise<IssuedRefreshToken> {
  const token = generateOpaqueToken();
  const { id } = await db.refreshToken.create({
    data: { userId, familyId, tokenHash: hashOpaqueToken(token), expiresAt: refreshExpiry() },
    select: { id: true },
  });
  return { id, token };
}

async function revokeFamily(familyId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Swaps a valid refresh token for a new one in the same family (spec section 6). Presenting a
 * token that was already revoked is treated as theft: the whole family is revoked.
 */
export async function rotateRefreshToken(token: string): Promise<RotatedRefreshToken> {
  const current = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashOpaqueToken(token) },
    include: { user: true },
  });
  if (!current) throw invalidSession();
  if (current.revokedAt) {
    await revokeFamily(current.familyId);
    throw invalidSession();
  }
  if (current.expiresAt <= new Date() || current.user.deactivatedAt) throw invalidSession();

  try {
    const next = await prisma.$transaction(async (tx) => {
      const issued = await issueRefreshToken(tx, current.userId, current.familyId);
      // The `revokedAt: null` guard makes concurrent rotations of one token race for this row.
      const { count } = await tx.refreshToken.updateMany({
        where: { id: current.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedById: issued.id },
      });
      if (count === 0) throw new RotationRaceLost();
      return issued;
    });
    return { token: next.token, user: current.user };
  } catch (error) {
    if (!(error instanceof RotationRaceLost)) throw error;
    await revokeFamily(current.familyId);
    throw invalidSession();
  }
}

/** Revokes one refresh token (logout). Unknown or already revoked tokens are ignored. */
export async function revokeRefreshToken(token: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashOpaqueToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Revokes every live refresh token of a user: signs them out everywhere (password change,
 * deactivation, reactivation).
 */
export async function revokeAllRefreshTokens(db: Db, userId: string): Promise<void> {
  await db.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
