import { AVATAR_FIELD } from '@odin/shared';
import type { CurrentUser, Me, UpdateMeRequest } from '@odin/shared';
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
