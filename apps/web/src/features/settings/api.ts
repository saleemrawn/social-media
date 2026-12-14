import { AVATAR_FIELD } from '@odin/shared';
import type {
  AuthResponse,
  ChangeEmailRequest,
  ChangePasswordRequest,
  ChangeUsernameRequest,
  CurrentUser,
  DeactivateRequest,
  EmailStatus,
  Me,
  UpdateMeRequest,
} from '@odin/shared';
import { api } from '@/shared/api';

/** The signed-in user with the settings the profile form edits (`GET /me`). */
export function fetchMe(signal: AbortSignal): Promise<Me> {
  return api.get<Me>('/me', { signal });
}

/** Saves the profile fields; the API trims them and answers with what it stored. */
export function updateProfile(input: Pick<UpdateMeRequest, 'displayName' | 'bio'>): Promise<Me> {
  return api.patch<Me>('/me', input);
}

/** Uploads a new avatar as multipart (spec section 9) and returns the updated user. */
export function uploadAvatar(file: File): Promise<CurrentUser> {
  const body = new FormData();
  body.append(AVATAR_FIELD, file);
  return api.put<CurrentUser>('/me/avatar', body);
}

/** Removes the avatar; the app falls back to initials. */
export function removeAvatar(): Promise<void> {
  return api.delete<undefined>('/me/avatar');
}

/** Renames the account (spec 5.8); `409` on `username` when the name is taken. */
export function changeUsername(input: ChangeUsernameRequest): Promise<CurrentUser> {
  return api.patch<CurrentUser>('/me/username', input);
}

/**
 * Changes the address (spec 5.10): an unverified one is replaced at once, a verified one waits
 * as `pendingEmail` until the emailed link is opened.
 */
export function changeEmail(input: ChangeEmailRequest): Promise<EmailStatus> {
  return api.patch<EmailStatus>('/me/email', input);
}

/** Drops a pending address and its link (`204`, also when nothing is pending). */
export function cancelPendingEmail(): Promise<void> {
  return api.delete<undefined>('/me/email/pending');
}

/**
 * Changes the password (spec 5.8). It revokes every refresh token and answers with a new session
 * and cookie, so it holds the refresh lock until then: no refresh may send the revoked cookie.
 */
export function changePassword(input: ChangePasswordRequest): Promise<AuthResponse> {
  return api.patch<AuthResponse>('/me/password', input, { holdsRefreshLock: true });
}

/**
 * Makes the account private or public (spec 5.4). Going public accepts every pending follow
 * request on the server, in the same transaction.
 */
export function updatePrivacy(isPrivate: boolean): Promise<Me> {
  return api.patch<Me>('/me', { isPrivate } satisfies UpdateMeRequest);
}

/**
 * Deactivates the account (spec 5.8): every refresh token is revoked and open sockets are closed,
 * so the caller signs this tab out once it answers `204`.
 */
export function deactivateAccount(input: DeactivateRequest): Promise<void> {
  return api.post<undefined>('/me/deactivate', input);
}
