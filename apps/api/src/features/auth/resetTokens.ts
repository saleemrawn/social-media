import { config } from '../../core/config.js';
import { prisma, type Db } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { generateOpaqueToken, hashOpaqueToken } from './opaqueToken.js';

/** A stored reset token that was unused and unexpired when looked up. */
export interface UsableResetToken {
  readonly id: string;
  readonly userId: string;
}

function invalidResetToken(): AppError {
  return new AppError(
    'INVALID_RESET_TOKEN',
    'This reset link is invalid or has expired. Request a new one.',
  );
}

/**
 * Deletes every reset token of a user, used or not: on a new request, and whenever the password
 * changes another way (settings, reactivation), so an old link can't undo it (spec 5.9).
 */
export async function deleteResetTokens(db: Db, userId: string): Promise<void> {
  await db.passwordResetToken.deleteMany({ where: { userId } });
}

/**
 * Replaces the user's reset tokens with a new one and returns it raw, for the emailed link. Only
 * its hash is stored. Deleting all old rows also prunes expired and used ones (spec 5.9).
 */
export async function issueResetToken(db: Db, userId: string): Promise<string> {
  await deleteResetTokens(db, userId);
  const token = generateOpaqueToken();
  await db.passwordResetToken.create({
    data: {
      userId,
      tokenHash: hashOpaqueToken(token),
      expiresAt: new Date(Date.now() + config.resetTokenTtlMs),
    },
  });
  return token;
}

/** The token behind a reset link, or 400 INVALID_RESET_TOKEN if it's unknown, used or expired. */
export async function findUsableResetToken(token: string): Promise<UsableResetToken> {
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashOpaqueToken(token) },
    select: { id: true, userId: true, usedAt: true, expiresAt: true },
  });
  if (!row || row.usedAt || row.expiresAt <= new Date()) throw invalidResetToken();
  return { id: row.id, userId: row.userId };
}

/**
 * Marks the token used and deletes the user's other reset tokens. The `usedAt: null` guard makes
 * concurrent resets with one token race for the row: the loser gets INVALID_RESET_TOKEN.
 */
export async function claimResetToken(db: Db, resetToken: UsableResetToken): Promise<void> {
  const now = new Date();
  const { count } = await db.passwordResetToken.updateMany({
    where: { id: resetToken.id, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (count === 0) throw invalidResetToken();
  await db.passwordResetToken.deleteMany({
    where: { userId: resetToken.userId, id: { not: resetToken.id } },
  });
}
