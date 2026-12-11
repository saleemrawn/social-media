import type { FollowResponse, Paginated, UserSummary } from '@odin/shared';
import { api, withCursor } from '@/shared/api';

function followPath(username: string): string {
  return `/users/${encodeURIComponent(username)}/follow`;
}

function requestPath(userId: string): string {
  return `/me/follow-requests/${encodeURIComponent(userId)}`;
}

/** Follows a public account, or requests to follow a private one (spec 5.4). Verified only. */
export function followUser(username: string): Promise<FollowResponse> {
  return api.post<FollowResponse>(followPath(username));
}

/** Unfollows, or cancels a pending request. Idempotent. */
export function unfollowUser(username: string): Promise<void> {
  return api.delete<void>(followPath(username));
}

/** One page of the viewer's incoming follow requests, newest first. */
export function fetchFollowRequests(
  cursor: string | null,
  signal: AbortSignal,
): Promise<Paginated<UserSummary>> {
  return api.get<Paginated<UserSummary>>(withCursor('/me/follow-requests', cursor), { signal });
}

/** Accepts a pending request (spec 5.4): `404` once it is no longer pending. */
export function acceptFollowRequest(userId: string): Promise<void> {
  return api.post<void>(`${requestPath(userId)}/accept`);
}

/** Rejects a pending request, silently. Idempotent. */
export function rejectFollowRequest(userId: string): Promise<void> {
  return api.delete<void>(requestPath(userId));
}
