import type { UserSearchResponse } from '@odin/shared';
import { api } from '@/shared/api';

/** Accounts whose username or display name starts with `query` (spec section 7), at most 20. */
export function searchUsers(query: string, signal: AbortSignal): Promise<UserSearchResponse> {
  return api.get<UserSearchResponse>(`/users/search?q=${encodeURIComponent(query)}`, { signal });
}
