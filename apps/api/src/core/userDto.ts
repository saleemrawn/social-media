import type { CurrentUser, UserSummary } from '@odin/shared';
import type { Prisma, User } from '../generated/prisma/client.js';

/** Avatars are stored relative to UPLOAD_DIR (e.g. `avatars/{file}.webp`) and served under it. */
const UPLOADS_URL_PREFIX = '/uploads/';

export type UserSummarySource = Pick<
  User,
  'id' | 'username' | 'displayName' | 'avatarPath' | 'isPrivate'
>;
export type CurrentUserSource = UserSummarySource &
  Pick<User, 'email' | 'emailVerifiedAt' | 'pendingEmail'>;

/** Selects exactly the columns `UserSummarySource` needs. */
export const USER_SUMMARY_SELECT = Object.freeze({
  id: true,
  username: true,
  displayName: true,
  avatarPath: true,
  isPrivate: true,
} as const satisfies Prisma.UserSelect);

/** Selects exactly the columns `CurrentUserSource` needs. */
export const CURRENT_USER_SELECT = Object.freeze({
  ...USER_SUMMARY_SELECT,
  email: true,
  emailVerifiedAt: true,
  pendingEmail: true,
} as const satisfies Prisma.UserSelect);

export function toUserSummary(user: UserSummarySource): UserSummary {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarPath ? `${UPLOADS_URL_PREFIX}${user.avatarPath}` : null,
    isPrivate: user.isPrivate,
  };
}

export function toCurrentUser(user: CurrentUserSource): CurrentUser {
  return {
    ...toUserSummary(user),
    email: user.email,
    emailVerified: user.emailVerifiedAt !== null,
    pendingEmail: user.pendingEmail,
  };
}
