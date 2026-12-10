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

/** A new email address, normalised like stored ones: register and PATCH /me/email. */
function emailField() {
  return requiredString('email', 'Email')
    .customSanitizer(normalizeEmail)
    .custom(sharedRule(validateEmail));
}

export const registerValidators = [
  usernameField(),
  emailField(),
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

/** PATCH /me/email (spec 5.10) */
export const changeEmailValidators = [emailField(), currentPasswordField()];

/**
 * An email that is only checked for presence, like the login identifier: a malformed one simply
 * matches no account, so the format isn't worth a separate answer.
 */
function presentEmailField() {
  return requiredString('email', 'Email')
    .customSanitizer(normalizeEmail)
    .notEmpty()
    .withMessage('Email is required');
}

/** POST /auth/reactivate (spec 5.8): a wrong email gets the generic 401. */
export const reactivateValidators = [
  presentEmailField(),
  currentPasswordField(),
  newPasswordField(),
];

/**
 * POST /auth/forgot-password (spec 5.9). Both fields are checked for presence only: a malformed
 * value just matches no account, and the answer must not differ from a non-match.
 */
export const forgotPasswordValidators = [
  presentEmailField(),
  requiredString('username', 'Username')
    .customSanitizer(normalizeUsername)
    .notEmpty()
    .withMessage('Username is required'),
];

/** POST /auth/verify-email (spec 5.10): an unknown token gets INVALID_VERIFICATION_TOKEN. */
export const verifyEmailValidators = [
  requiredString('token', 'Verification token')
    .notEmpty()
    .withMessage('Verification token is required'),
];

/**
 * POST /auth/reset-password (spec 5.9). The user has forgotten the current password, so the new
 * one only has to follow the normal password rules.
 */
export const resetPasswordValidators = [
  requiredString('token', 'Reset token').notEmpty().withMessage('Reset token is required'),
  requiredString('newPassword', 'New password').custom(sharedRule(validatePassword)),
];
