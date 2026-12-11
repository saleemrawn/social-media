import type { Paginated, PostDTO } from '@odin/shared';
import { api, withCursor } from '@/shared/api';

/** One page of the home feed (spec 5.3): the first when `cursor` is null. */
export function fetchFeed(cursor: string | null, signal: AbortSignal): Promise<Paginated<PostDTO>> {
  return api.get<Paginated<PostDTO>>(withCursor('/feed', cursor), { signal });
}
