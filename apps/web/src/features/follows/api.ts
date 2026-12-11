import type { FollowResponse } from '@odin/shared';
import { api } from '@/shared/api';

function followPath(username: string): string {
  return `/users/${encodeURIComponent(username)}/follow`;
}

/** Follows a public account, or requests to follow a private one (spec 5.4). Verified only. */
export function followUser(username: string): Promise<FollowResponse> {
  return api.post<FollowResponse>(followPath(username));
}

/** Unfollows, or cancels a pending request. Idempotent. */
export function unfollowUser(username: string): Promise<void> {
  return api.delete<void>(followPath(username));
}
