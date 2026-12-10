import {
  normalizeEmail,
  normalizeUsername,
  type ForgotPasswordRequest,
  type ResetPasswordRequest,
} from '@odin/shared';
import { config } from '../../core/config.js';
import { prisma } from '../../core/db.js';
import {
  appLink,
  passwordChangedEmail,
  passwordResetEmail,
  sendMailSafely,
} from '../../core/mail/index.js';
import { disconnectUser } from '../../core/realtime/index.js';
import { hashPassword } from './passwords.js';
import { revokeAllRefreshTokens } from './refreshTokens.js';
import { claimResetToken, findUsableResetToken, issueResetToken } from './resetTokens.js';

/** The answer to every forgot-password request, whether or not an account matched (spec 5.9). */
export const FORGOT_PASSWORD_MESSAGE = "If an account matches, we've emailed a reset link.";

const RESET_PAGE_PATH = '/reset-password';

/**
 * POST /auth/forgot-password (spec 5.9). Emails a reset link when the email and username belong
 * to the same account, deactivated or unverified included. Only the current `email` matches,
 * never a `pendingEmail`. The caller answers the same either way, and the mail isn't awaited.
 */
export async function requestPasswordReset(input: ForgotPasswordRequest): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { email: normalizeEmail(input.email) },
    select: { id: true, username: true, email: true },
  });
  if (!user || user.username !== normalizeUsername(input.username)) return;

  const token = await prisma.$transaction((tx) => issueResetToken(tx, user.id));
  void sendMailSafely(
    'password reset',
    passwordResetEmail({
      to: user.email,
      username: user.username,
      link: appLink(RESET_PAGE_PATH, token),
      expiresInMs: config.resetTokenTtlMs,
    }),
  );
}

/**
 * POST /auth/reset-password (spec 5.9): sets the new password, signs the account out everywhere
 * (refresh tokens and open sockets), reactivates it if deactivated and verifies its email if unverified, then emails a notice.
 * The token is checked before the slow bcrypt hash, so a bad link costs no hashing.
 */
export async function resetPassword(input: ResetPasswordRequest): Promise<void> {
  const resetToken = await findUsableResetToken(input.token);
  const passwordHash = await hashPassword(input.newPassword);
  const userId = resetToken.userId;

  const user = await prisma.$transaction(async (tx) => {
    await claimResetToken(tx, resetToken);
    // Changing the hash also makes a concurrent reactivation, which matches on the old one, lose.
    const updated = await tx.user.update({
      where: { id: userId },
      data: { passwordHash, deactivatedAt: null },
      select: { username: true, email: true },
    });
    // Using the link proves control of the inbox; an existing verification date is kept.
    await tx.user.updateMany({
      where: { id: userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date() },
    });
    await revokeAllRefreshTokens(tx, userId);
    return updated;
  });

  // Signing out everywhere includes open sockets: the handshake only checks auth on connect.
  disconnectUser(userId);
  void sendMailSafely(
    'password changed',
    passwordChangedEmail({ to: user.email, username: user.username }),
  );
}
