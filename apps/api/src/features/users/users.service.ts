import type { Paginated, PostDTO, Profile, UserReply, UserSearchResponse } from '@odin/shared';
import { USER_SEARCH_MAX_RESULTS } from '@odin/shared';
import { escapeLikePattern, prisma } from '../../core/db.js';
import type { PageQuery } from '../../core/pagination.js';
import { USER_SUMMARY_SELECT, toUserSummary } from '../../core/userDto.js';
import { findContentUser, profileWhere, userNotFound } from '../../core/userLookup.js';
import { visibleProfileWhere } from '../../core/visibility.js';
import { listAuthorPosts, listAuthorReplies } from '../posts/index.js';
import { profileSelect, toProfile } from './users.mapper.js';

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
