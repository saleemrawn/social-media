import { config } from '../../core/config.js';
import { prisma, type Db } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { generateOpaqueToken, hashOpaqueToken } from './opaqueToken.js';

/** A stored verification token that was unused and unexpired when looked up. */
export interface UsableVerificationToken {
  readonly id: string;
  readonly userId: string;
  /** The address this token verifies. */
  readonly email: string;
}

export function invalidVerificationToken(): AppError {
  return new AppError(
    'INVALID_VERIFICATION_TOKEN',
    'This verification link is invalid or has expired. Request a new one.',
  );
}

/**
 * Deletes every verification token of a user, used or not, so only the newest link works and
 * expired or used rows are pruned without a background job (spec 5.10).
 */
export async function deleteVerificationTokens(db: Db, userId: string): Promise<void> {
  await db.emailVerificationToken.deleteMany({ where: { userId } });
}

/**
 * Replaces the user's verification tokens with a new one bound to `email` and returns it raw, for
 * the emailed link. Only its hash is stored.
 */
export async function issueVerificationToken(
  db: Db,
  userId: string,
  email: string,
): Promise<string> {
  await deleteVerificationTokens(db, userId);
  const token = generateOpaqueToken();
  await db.emailVerificationToken.create({
    data: {
      userId,
      email,
      tokenHash: hashOpaqueToken(token),
      expiresAt: new Date(Date.now() + config.verifyTokenTtlMs),
    },
  });
  return token;
}

/** The token behind a verification link, or 400 INVALID_VERIFICATION_TOKEN if unusable. */
export async function findUsableVerificationToken(token: string): Promise<UsableVerificationToken> {
  const row = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash: hashOpaqueToken(token) },
    select: { id: true, userId: true, email: true, usedAt: true, expiresAt: true },
  });
  if (!row || row.usedAt || row.expiresAt <= new Date()) throw invalidVerificationToken();
  return { id: row.id, userId: row.userId, email: row.email };
}

/**
 * Marks the token used and deletes the user's other verification tokens. The `usedAt: null` guard
 * makes concurrent uses of one link race for the row: the loser gets INVALID_VERIFICATION_TOKEN.
 */
export async function claimVerificationToken(
  db: Db,
  verificationToken: UsableVerificationToken,
): Promise<void> {
  const now = new Date();
  const { count } = await db.emailVerificationToken.updateMany({
    where: { id: verificationToken.id, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (count === 0) throw invalidVerificationToken();
  await db.emailVerificationToken.deleteMany({
    where: { userId: verificationToken.userId, id: { not: verificationToken.id } },
  });
}
