import type { VerifyEmailRequest } from '@odin/shared';
import { config } from '../../core/config.js';
import { isUniqueViolation, prisma, type Db } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { appLink, emailVerificationEmail, sendMailSafely } from '../../core/mail/index.js';
import type { AuthUser } from '../../core/passport.js';
import { deleteResetTokens } from './resetTokens.js';
import {
  claimVerificationToken,
  findUsableVerificationToken,
  invalidVerificationToken,
  issueVerificationToken,
  type UsableVerificationToken,
} from './verificationTokens.js';

const VERIFY_PAGE_PATH = '/verify-email';
const NOTHING_TO_VERIFY_MESSAGE = 'Your email is already verified';
const EMAIL_TAKEN_MESSAGE = 'That email address is now used by another account';

export interface VerificationEmailInput {
  readonly to: string;
  readonly username: string;
  /** The raw token from `issueVerificationToken`. */
  readonly token: string;
}

/** Emails a verification link without awaiting delivery; call it after the token commits. */
export function sendVerificationEmail({ to, username, token }: VerificationEmailInput): void {
  void sendMailSafely(
    'email verification',
    emailVerificationEmail({
      to,
      username,
      link: appLink(VERIFY_PAGE_PATH, token),
      expiresInMs: config.verifyTokenTtlMs,
    }),
  );
}

/**
 * Applies a claimed token to its account. Each update matches on the token's address, so a
 * token whose address is neither `email` nor `pendingEmail` (superseded) changes nothing.
 * Returns whether one of them matched.
 */
async function applyVerification(db: Db, token: UsableVerificationToken): Promise<boolean> {
  const now = new Date();
  const current = await db.user.updateMany({
    where: { id: token.userId, email: token.email },
    data: { emailVerifiedAt: now },
  });
  if (current.count > 0) return true;

  // A pending address replaces the current one; the unique index on `email` rejects it if
  // another account took the address meanwhile.
  const pending = await db.user.updateMany({
    where: { id: token.userId, pendingEmail: token.email },
    data: { email: token.email, pendingEmail: null, emailVerifiedAt: now },
  });
  if (pending.count === 0) return false;
  // Reset links went to the old address, so none may outlive the change (spec 5.9).
  await deleteResetTokens(db, token.userId);
  return true;
}

/**
 * POST /auth/verify-email (spec 5.10): needs no auth, since a token only ever verifies the address
 * it was issued for. A pending address taken by another account meanwhile gives 409 and rolls
 * back, leaving the token unused.
 */
export async function verifyEmail({ token }: VerifyEmailRequest): Promise<void> {
  const verificationToken = await findUsableVerificationToken(token);
  try {
    await prisma.$transaction(async (tx) => {
      await claimVerificationToken(tx, verificationToken);
      if (!(await applyVerification(tx, verificationToken))) throw invalidVerificationToken();
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError('CONFLICT', EMAIL_TAKEN_MESSAGE);
    throw error;
  }
}

/** The address a resend goes to: a pending one first, else the current email if unverified. */
function addressToVerify(user: AuthUser): string | null {
  if (user.pendingEmail !== null) return user.pendingEmail;
  return user.emailVerifiedAt === null ? user.email : null;
}

/**
 * POST /me/email/verification (spec 5.10): replaces any earlier link with a new one, or 409 when
 * there is nothing to verify.
 */
export async function resendVerification(user: AuthUser): Promise<void> {
  const to = addressToVerify(user);
  if (to === null) throw new AppError('CONFLICT', NOTHING_TO_VERIFY_MESSAGE);
  const token = await prisma.$transaction((tx) => issueVerificationToken(tx, user.id, to));
  sendVerificationEmail({ to, username: user.username, token });
}
