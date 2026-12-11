import type { CurrentUser, Me } from '@odin/shared';

/** The signed-in user as the session holds it: `Me` without the profile-only `bio`. */
export function toCurrentUser({
  id,
  username,
  displayName,
  avatarUrl,
  isPrivate,
  email,
  emailVerified,
  pendingEmail,
}: Me): CurrentUser {
  return { id, username, displayName, avatarUrl, isPrivate, email, emailVerified, pendingEmail };
}
