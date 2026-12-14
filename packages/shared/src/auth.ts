import { codePointLength } from './text.js';

export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt ignores input past 72 bytes, so longer passwords are rejected outright. */
export const PASSWORD_MAX_BYTES = 72;
/**
 * A password needs one character of each class (the defaults of validator.js's
 * `isStrongPassword`), in Unicode terms: a symbol is anything but a letter or a digit.
 */
const PASSWORD_CHARACTER_CLASSES: readonly RegExp[] = [
  /\p{Ll}/u,
  /\p{Lu}/u,
  /\p{Nd}/u,
  /[^\p{L}\p{N}]/u,
];
export const PASSWORD_RULES_MESSAGE =
  'Password must include an uppercase letter, a lowercase letter, a number and a symbol';
/** The hint under every field that sets a password. */
export const PASSWORD_HINT =
  'At least 8 characters, with upper and lower case letters, a number and a symbol';
export const EMAIL_MAX_LENGTH = 254;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const utf8 = new TextEncoder();

export function passwordByteLength(value: string): number {
  return utf8.encode(value).length;
}

export function validatePassword(value: string): string | null {
  if (value.length === 0) return 'Password is required';
  if (codePointLength(value) < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
  }
  if (passwordByteLength(value) > PASSWORD_MAX_BYTES) return 'Password is too long';
  if (!PASSWORD_CHARACTER_CLASSES.every((pattern) => pattern.test(value))) {
    return PASSWORD_RULES_MESSAGE;
  }
  return null;
}

export const SAME_PASSWORD_MESSAGE = 'New password must be different from your current password';

/** A replacement password (settings, reactivation): the normal rules, and not the current one. */
export function validateNewPassword(newPassword: string, currentPassword: string): string | null {
  const problem = validatePassword(newPassword);
  if (problem) return problem;
  return newPassword === currentPassword ? SAME_PASSWORD_MESSAGE : null;
}

/** The repeated new password. The API never sees it, so this check is the client's alone. */
export function validatePasswordConfirmation(
  password: string,
  confirmation: string,
): string | null {
  if (confirmation.length === 0) return 'Confirm your new password';
  return confirmation === password ? null : "Passwords don't match";
}

/** Emails are stored lowercase; normalise any input before validating or comparing it. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validateEmail(value: string): string | null {
  const email = normalizeEmail(value);
  if (email.length === 0) return 'Email is required';
  if (email.length > EMAIL_MAX_LENGTH) return 'Email is too long';
  if (!EMAIL_PATTERN.test(email)) return 'Enter a valid email address';
  return null;
}

/** POST /auth/register */
export interface RegisterRequest {
  username: string;
  email: string;
  password: string;
  displayName: string;
}

/** POST /auth/login: `identifier` is an email or a username. */
export interface LoginRequest {
  identifier: string;
  password: string;
}

/** PATCH /me/password: `newPassword` must differ from `currentPassword`. */
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

/** POST /auth/reactivate: restores a deactivated account and sets a new password (spec 5.8). */
export interface ReactivateRequest {
  email: string;
  currentPassword: string;
  newPassword: string;
}

/** POST /auth/forgot-password: both must belong to the same account (spec 5.9). */
export interface ForgotPasswordRequest {
  email: string;
  username: string;
}

/** POST /auth/forgot-password always answers with this generic message. */
export interface ForgotPasswordResponse {
  message: string;
}

/** POST /auth/reset-password: `token` comes from the emailed reset link. */
export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

/** POST /auth/verify-email: `token` comes from the emailed verification link (spec 5.10). */
export interface VerifyEmailRequest {
  token: string;
}

/** PATCH /me/email: a verified account's new address waits as `pendingEmail` (spec 5.10). */
export interface ChangeEmailRequest {
  email: string;
  currentPassword: string;
}

/** PATCH /me/email answers with the account's addresses after the change. */
export interface EmailStatus {
  email: string;
  pendingEmail: string | null;
  emailVerified: boolean;
}
