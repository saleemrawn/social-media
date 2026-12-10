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

/** A replacement password: the normal password rules, and it must differ from `currentPassword`. */
function newPasswordField() {
  return requiredString('newPassword', 'New password')
    .custom(sharedRule(validatePassword))
    .bail()
    .custom(
      (value: string, { req }) =>
        (req.body as { currentPassword?: unknown }).currentPassword !== value,
    )
    .withMessage(SAME_PASSWORD_MESSAGE);
}

/** PATCH /me/password */
export const changePasswordValidators = [currentPasswordField(), newPasswordField()];

/**
 * POST /auth/reactivate (spec 5.8). The email is only checked for presence, like the login
 * identifier: a wrong one gets the generic 401, so the format isn't worth a separate answer.
 */
export const reactivateValidators = [
  requiredString('email', 'Email')
    .customSanitizer(normalizeEmail)
    .notEmpty()
    .withMessage('Email is required'),
  currentPasswordField(),
  newPasswordField(),
];
