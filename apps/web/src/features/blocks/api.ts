import { api } from '@/shared/api';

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
