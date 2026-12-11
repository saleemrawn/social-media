import type { Paginated, PostDTO } from '@odin/shared';
import { api } from '@/shared/api';

/** One page of the home feed (spec 5.3): the first when `cursor` is null. */
export function fetchFeed(cursor: string | null, signal: AbortSignal): Promise<Paginated<PostDTO>> {
  const query = cursor === null ? '' : `?${new URLSearchParams({ cursor }).toString()}`;
  return api.get<Paginated<PostDTO>>(`/feed${query}`, { signal });
}
