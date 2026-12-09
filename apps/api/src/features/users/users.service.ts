import type { Paginated, PostDTO, Profile, UserReply, UserSearchResponse } from '@odin/shared';
import { USER_SEARCH_MAX_RESULTS } from '@odin/shared';
import { escapeLikePattern, prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import type { PageQuery } from '../../core/pagination.js';
import { USER_SUMMARY_SELECT, toUserSummary } from '../../core/userDto.js';
import { canView, visibleProfileWhere } from '../../core/visibility.js';
import type { User } from '../../generated/prisma/client.js';
import { listAuthorPosts, listAuthorReplies } from '../posts/index.js';
import { profileSelect, toProfile } from './users.mapper.js';

/** Enough of a user for other features to act on (follow, list) and to check visibility. */
export type ProfileUser = Pick<User, 'id' | 'isPrivate' | 'deactivatedAt'>;

const PROFILE_USER_SELECT = Object.freeze({ id: true, isPrivate: true, deactivatedAt: true });

function userNotFound(): AppError {
  return new AppError('NOT_FOUND', 'User not found');
}

function profileWhere(viewerId: string, username: string) {
  return { AND: [{ username }, visibleProfileWhere(viewerId)] };
}

/** The user behind a profile header the viewer may see (spec 5.1), or 404. */
export async function findProfileUser(viewerId: string, username: string): Promise<ProfileUser> {
  const user = await prisma.user.findFirst({
    where: profileWhere(viewerId, username),
    select: PROFILE_USER_SELECT,
  });
  if (!user) throw userNotFound();
  return user;
}

/**
 * The user whose content (posts, replies, follow lists) the viewer may see, or 404. Step A8 adds
 * private accounts to `canView` and decides the error a non-follower gets.
 */
export async function findContentUser(viewerId: string, username: string): Promise<ProfileUser> {
  const user = await findProfileUser(viewerId, username);
  if (!canView(viewerId, user)) throw userNotFound();
  return user;
}

export async function getProfile(viewerId: string, username: string): Promise<Profile> {
  const row = await prisma.user.findFirst({
    where: profileWhere(viewerId, username),
    select: profileSelect(viewerId),
  });
  if (!row) throw userNotFound();
  return toProfile(row);
}

/** Case-insensitive prefix match on username or display name (spec section 7). */
export async function searchUsers(viewerId: string, query: string): Promise<UserSearchResponse> {
  const prefix = { startsWith: escapeLikePattern(query), mode: 'insensitive' } as const;
  const rows = await prisma.user.findMany({
    where: {
      AND: [visibleProfileWhere(viewerId), { OR: [{ username: prefix }, { displayName: prefix }] }],
    },
    orderBy: { username: 'asc' },
    take: USER_SEARCH_MAX_RESULTS,
    select: USER_SUMMARY_SELECT,
  });
  return { items: rows.map(toUserSummary) };
}

export async function getUserPosts(
  viewerId: string,
  username: string,
  page: PageQuery,
): Promise<Paginated<PostDTO>> {
  const user = await findContentUser(viewerId, username);
  return listAuthorPosts(viewerId, user.id, page);
}

export async function getUserReplies(
  viewerId: string,
  username: string,
  page: PageQuery,
): Promise<Paginated<UserReply>> {
  const user = await findContentUser(viewerId, username);
  return listAuthorReplies(viewerId, user.id, page);
}
