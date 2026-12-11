import type {
  CreatePostRequest,
  Paginated,
  PostDTO,
  ThreadPost,
  ThreadResponse,
} from '@odin/shared';
import { api } from '@/shared/api';

function postPath(id: string): string {
  return `/posts/${encodeURIComponent(id)}`;
}

/** A top-level post, or a reply when `parentId` is set. Verified users only (spec 5.10). */
export function createPost(input: CreatePostRequest): Promise<PostDTO> {
  return api.post<PostDTO>('/posts', input);
}

/** A post with its ancestor chain, root first (spec 5.2). */
export function fetchThread(id: string, signal: AbortSignal): Promise<ThreadResponse> {
  return api.get<ThreadResponse>(postPath(id), { signal });
}

/** One page of a post's direct replies, oldest first: the first when `cursor` is null. */
export function fetchReplies(
  id: string,
  cursor: string | null,
  signal: AbortSignal,
): Promise<Paginated<ThreadPost>> {
  const query = cursor === null ? '' : `?${new URLSearchParams({ cursor }).toString()}`;
  return api.get<Paginated<ThreadPost>>(`${postPath(id)}/replies${query}`, { signal });
}
