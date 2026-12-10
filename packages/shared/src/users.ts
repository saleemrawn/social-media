import { codePointLength } from './text.js';

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 15;
export const USERNAME_PATTERN = /^[a-z0-9_]+$/;
export const DISPLAY_NAME_MIN_LENGTH = 1;
export const DISPLAY_NAME_MAX_LENGTH = 50;
export const BIO_MAX_LENGTH = 160;

/** Route segments a username could shadow (see spec section 11). */
export const RESERVED_USERNAMES: readonly string[] = Object.freeze([
  'login',
  'register',
  'reactivate',
  'forgot-password',
  'reset-password',
  'verify-email',
  'search',
  'notifications',
  'settings',
  'post',
  'api',
  'uploads',
  'admin',
  'me',
]);

/** Usernames are stored lowercase; normalise any input before validating or comparing it. */
export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function isReservedUsername(value: string): boolean {
  return RESERVED_USERNAMES.includes(normalizeUsername(value));
}

export function validateUsername(value: string): string | null {
  const username = normalizeUsername(value);
  if (username.length === 0) return 'Username is required';
  if (username.length < USERNAME_MIN_LENGTH || username.length > USERNAME_MAX_LENGTH) {
    return `Username must be ${USERNAME_MIN_LENGTH}–${USERNAME_MAX_LENGTH} characters`;
  }
  if (!USERNAME_PATTERN.test(username)) {
    return 'Username may only contain letters, numbers and underscores';
  }
  if (isReservedUsername(username)) return 'That username is not available';
  return null;
}

export function validateDisplayName(value: string): string | null {
  const length = codePointLength(value.trim());
  if (length < DISPLAY_NAME_MIN_LENGTH) return 'Display name is required';
  if (length > DISPLAY_NAME_MAX_LENGTH) {
    return `Display name must be at most ${DISPLAY_NAME_MAX_LENGTH} characters`;
  }
  return null;
}

export function validateBio(value: string): string | null {
  if (codePointLength(value.trim()) > BIO_MAX_LENGTH) {
    return `Bio must be at most ${BIO_MAX_LENGTH} characters`;
  }
  return null;
}

/** PATCH /me: at least one field; unknown fields are ignored. */
export interface UpdateMeRequest {
  displayName?: string;
  bio?: string;
  isPrivate?: boolean;
}

/** PATCH /me/username */
export interface ChangeUsernameRequest {
  username: string;
  currentPassword: string;
}

/** POST /me/deactivate */
export interface DeactivateRequest {
  currentPassword: string;
}

/** GET /users/search returns at most this many users (spec section 7). */
export const USER_SEARCH_MAX_RESULTS = 20;
export const USER_SEARCH_QUERY_MAX_LENGTH = 50;

/** Largest avatar upload accepted, before processing (spec section 9). */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
