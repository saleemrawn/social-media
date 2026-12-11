import type { Paginated, PostDTO, Profile, UserReply, UserSummary } from '@odin/shared';
import { api, withCursor } from '@/shared/api';

/** A reply keyed by its own id, so a paginated list can tell entries apart. */
export interface ReplyItem extends UserReply {
  id: string;
}

export type FollowListKind = 'followers' | 'following';

function userPath(username: string, suffix = ''): string {
  return `/users/${encodeURIComponent(username)}${suffix}`;
}

function fetchPage<T>(path: string, cursor: string | null, signal: AbortSignal) {
  return api.get<Paginated<T>>(withCursor(path, cursor), { signal });
}

/** A profile header (spec section 7): 404 for an unknown, deactivated or blocking user. */
export function fetchProfile(username: string, signal: AbortSignal): Promise<Profile> {
  return api.get<Profile>(userPath(username), { signal });
}

/** The user's live top-level posts, newest first. */
export function fetchUserPosts(username: string, cursor: string | null, signal: AbortSignal) {
  return fetchPage<PostDTO>(userPath(username, '/posts'), cursor, signal);
}

/** The user's live replies, newest first, each with the post it answers. */
export async function fetchUserReplies(
  username: string,
  cursor: string | null,
  signal: AbortSignal,
): Promise<Paginated<ReplyItem>> {
  const page = await fetchPage<UserReply>(userPath(username, '/replies'), cursor, signal);
  return { ...page, items: page.items.map((reply) => ({ id: reply.post.id, ...reply })) };
}

/** Posts the user liked, newest like first. */
export function fetchUserLikes(username: string, cursor: string | null, signal: AbortSignal) {
  return fetchPage<PostDTO>(userPath(username, '/likes'), cursor, signal);
}

/** Who follows the user, or whom they follow, newest follow first. */
export function fetchFollowList(
  username: string,
  kind: FollowListKind,
  cursor: string | null,
  signal: AbortSignal,
) {
  return fetchPage<UserSummary>(userPath(username, `/${kind}`), cursor, signal);
}
