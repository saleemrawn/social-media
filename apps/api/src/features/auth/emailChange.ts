import type { ChangeEmailRequest, EmailStatus } from '@odin/shared';
import { isUniqueViolation, prisma, type Db } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { emailChangeRequestedEmail, sendMailSafely } from '../../core/mail/index.js';
import type { AuthUser } from '../../core/passport.js';
import { assertCurrentPassword } from './currentPassword.js';
import { sendVerificationEmail } from './emailVerification.js';
import { deleteResetTokens } from './resetTokens.js';
import { issueVerificationToken } from './verificationTokens.js';

const EMAIL_IN_USE_MESSAGE = 'An account with that email already exists';

const EMAIL_STATUS_SELECT = { email: true, pendingEmail: true, emailVerifiedAt: true } as const;

interface EmailStatusRow {
  readonly email: string;
  readonly pendingEmail: string | null;
  readonly emailVerifiedAt: Date | null;
}

function toEmailStatus(row: EmailStatusRow): EmailStatus {
  return {
    email: row.email,
    pendingEmail: row.pendingEmail,
    emailVerified: row.emailVerifiedAt !== null,
  };
}

function emailInUse(): AppError {
  return new AppError('CONFLICT', EMAIL_IN_USE_MESSAGE, [
    { field: 'email', message: EMAIL_IN_USE_MESSAGE },
  ]);
}

/**
 * Clears the pending address and deletes its links. Only links for an address other than the
 * current email go, so an unverified user's own link keeps working.
 */
async function clearPendingEmail(db: Db, userId: string): Promise<EmailStatusRow> {
  const row = await db.user.update({
    where: { id: userId },
    data: { pendingEmail: null },
    select: EMAIL_STATUS_SELECT,
  });
  await db.emailVerificationToken.deleteMany({ where: { userId, email: { not: row.email } } });
  return row;
}

/**
 * An unverified address was never proven, so it is replaced outright, along with its links and
 * any reset links it was sent. Returns the new link's token, or null if the account is verified
 * (the guard also catches one verified since `requireAuth` loaded it).
 */
async function replaceUnverifiedEmail(db: Db, userId: string, email: string) {
  const { count } = await db.user.updateMany({
    where: { id: userId, emailVerifiedAt: null },
    data: { email },
  });
  if (count === 0) return null;
  await deleteResetTokens(db, userId);
  return issueVerificationToken(db, userId, email);
}

/** A verified address stays in use until the new one is verified; any earlier link is replaced. */
async function setPendingEmail(db: Db, userId: string, email: string): Promise<string> {
  await db.user.update({ where: { id: userId }, data: { pendingEmail: email } });
  return issueVerificationToken(db, userId, email);
}

/** Applies the change and returns the account's addresses and the new link's token. */
async function applyEmailChange(userId: string, email: string) {
  try {
    return await prisma.$transaction(async (tx) => {
      const directToken = await replaceUnverifiedEmail(tx, userId, email);
      const token = directToken ?? (await setPendingEmail(tx, userId, email));
      const row = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: EMAIL_STATUS_SELECT,
      });
      return { row, token, isPending: directToken === null };
    });
  } catch (error) {
    // Lost a race with another account claiming the address.
    if (isUniqueViolation(error)) throw emailInUse();
    throw error;
  }
}

/**
 * PATCH /me/email (spec 5.10). Submitting the current address cancels a pending change. Another
 * account's email gives 409; another account's pending address doesn't, since whoever verifies
 * first gets it. Mail goes out once the change has committed.
 */
export async function changeEmail(
  user: AuthUser,
  { email, currentPassword }: ChangeEmailRequest,
): Promise<EmailStatus> {
  await assertCurrentPassword(user.id, currentPassword);
  if (email === user.email) {
    return toEmailStatus(await prisma.$transaction((tx) => clearPendingEmail(tx, user.id)));
  }
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    throw emailInUse();
  }

  const { row, token, isPending } = await applyEmailChange(user.id, email);
  sendVerificationEmail({ to: email, username: user.username, token });
  if (isPending) {
    void sendMailSafely(
      'email change notice',
      emailChangeRequestedEmail({ to: row.email, username: user.username, newEmail: email }),
    );
  }
  return toEmailStatus(row);
}

/** DELETE /me/email/pending (spec 5.10): idempotent, so nothing pending is still a success. */
export async function cancelPendingEmail(userId: string): Promise<void> {
  await prisma.$transaction((tx) => clearPendingEmail(tx, userId));
}
