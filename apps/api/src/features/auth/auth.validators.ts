import {
  normalizeEmail,
  normalizeUsername,
  validateDisplayName,
  validateEmail,
  validatePassword,
  validateUsername,
} from '@odin/shared';
import { requiredString, sharedRule } from '../../core/middleware/validate.js';

const SAME_PASSWORD_MESSAGE = 'New password must be different from your current password';

/** A new username, normalised like stored usernames: register and PATCH /me/username. */
export function usernameField() {
  return requiredString('username', 'Username')
    .customSanitizer(normalizeUsername)
    .custom(sharedRule(validateUsername));
}

/**
 * The password confirming a settings change. Presence only, like login: whether it matches is
 * checked in the service, which reports a mismatch on this field (`wrongCurrentPassword`).
 */
export function currentPasswordField() {
  return requiredString('currentPassword', 'Current password')
    .notEmpty()
    .withMessage('Current password is required');
}

export const registerValidators = [
  usernameField(),
  requiredString('email', 'Email')
    .customSanitizer(normalizeEmail)
    .custom(sharedRule(validateEmail)),
  requiredString('password', 'Password').custom(sharedRule(validatePassword)),
  requiredString('displayName', 'Display name').trim().custom(sharedRule(validateDisplayName)),
];

/** Login only checks presence: password rules are not revealed or enforced at sign-in. */
export const loginValidators = [
  requiredString('identifier', 'Username or email')
    .trim()
    .notEmpty()
    .withMessage('Username or email is required'),
  requiredString('password', 'Password').notEmpty().withMessage('Password is required'),
];

/** PATCH /me/password: the normal password rules, and the new password must differ. */
export const changePasswordValidators = [
  currentPasswordField(),
  requiredString('newPassword', 'New password')
    .custom(sharedRule(validatePassword))
    .bail()
    .custom(
      (value: string, { req }) =>
        (req.body as { currentPassword?: unknown }).currentPassword !== value,
    )
    .withMessage(SAME_PASSWORD_MESSAGE),
];
