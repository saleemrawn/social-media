import type {
  CreatePostRequest,
  LikeResponse,
  Paginated,
  PostDTO,
  ThreadPost,
  ThreadResponse,
} from '@odin/shared';
import { api, withCursor } from '@/shared/api';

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
  return api.get<Paginated<ThreadPost>>(withCursor(`${postPath(id)}/replies`, cursor), { signal });
}

/** Likes a live post the viewer can see, idempotently (spec 5.6). Verified users only. */
export function likePost(id: string): Promise<LikeResponse> {
  return api.post<LikeResponse>(`${postPath(id)}/like`);
}

/** Takes the viewer's like back, idempotently. */
export function unlikePost(id: string): Promise<LikeResponse> {
  return api.delete<LikeResponse>(`${postPath(id)}/like`);
}
