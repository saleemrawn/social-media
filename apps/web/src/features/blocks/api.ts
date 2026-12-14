import type { Paginated, UserSummary } from '@odin/shared';
import { api, withCursor } from '@/shared/api';

function blockPath(username: string): string {
  return `/users/${encodeURIComponent(username)}/block`;
}

/** Blocks a user (spec 5.5): silent, idempotent, and removes follows both ways. */
export function blockUser(username: string): Promise<void> {
  return api.post<void>(blockPath(username));
}

/** Unblocks a user. Idempotent; follows removed by the block are not restored. */
export function unblockUser(username: string): Promise<void> {
  return api.delete<void>(blockPath(username));
}

/** The users the viewer blocks, newest block first; deactivated users are left out. */
export function fetchBlockedUsers(
  cursor: string | null,
  signal: AbortSignal,
): Promise<Paginated<UserSummary>> {
  return api.get<Paginated<UserSummary>>(withCursor('/me/blocks', cursor), { signal });
}
