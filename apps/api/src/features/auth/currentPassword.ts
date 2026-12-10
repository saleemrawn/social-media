import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { checkPassword } from './passwords.js';

const WRONG_CURRENT_PASSWORD_MESSAGE = 'Current password is incorrect';

/**
 * A wrong current password on a settings change is a 400 on that field, not a 401: the client
 * treats any 401 as an expired session and would sign the user out.
 */
export function wrongCurrentPassword(): AppError {
  return new AppError('VALIDATION_ERROR', 'Invalid request', [
    { field: 'currentPassword', message: WRONG_CURRENT_PASSWORD_MESSAGE },
  ]);
}

/**
 * Confirms a signed-in user's password before a sensitive settings change (spec 5.8).
 * `requireAuth` has just loaded the user, and users are never hard-deleted.
 */
export async function assertCurrentPassword(userId: string, password: string): Promise<void> {
  const { passwordHash } = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!(await checkPassword(password, passwordHash))) throw wrongCurrentPassword();
}
