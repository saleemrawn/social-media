import { POST_IMAGE_ALT_FIELD, POST_IMAGES_FIELD } from '@odin/shared';
import type {
  CreatePostRequest,
  LikeResponse,
  Paginated,
  PostDTO,
  ThreadPost,
  ThreadResponse,
  UpdatePostRequest,
} from '@odin/shared';
import { api, withCursor } from '@/shared/api';

function postPath(id: string): string {
  return `/posts/${encodeURIComponent(id)}`;
}

/** An image to attach to a new post, with its alt text (empty for none). */
export interface PostImageInput {
  file: File;
  alt: string;
}

/** The post as multipart: the text fields, then each image with its alt text (spec section 9). */
function toFormData(input: CreatePostRequest, images: readonly PostImageInput[]): FormData {
  const body = new FormData();
  body.append('content', input.content);
  if (input.parentId !== undefined) body.append('parentId', input.parentId);
  images.forEach(({ file, alt }, index) => {
    body.append(`${POST_IMAGE_ALT_FIELD}[${index}]`, alt);
    body.append(POST_IMAGES_FIELD, file);
  });
  return body;
}

/**
 * A top-level post, or a reply when `parentId` is set. Verified users only (spec 5.10). With
 * images it goes as multipart, else as JSON.
 */
export function createPost(
  input: CreatePostRequest,
  images: readonly PostImageInput[] = [],
): Promise<PostDTO> {
  const body = images.length === 0 ? input : toFormData(input, images);
  return api.post<PostDTO>('/posts', body);
}

/**
 * Replaces the text of the viewer's own post or reply, keeping its images (spec 5.2). Verified
 * users only (spec 5.10).
 */
export function updatePost(id: string, input: UpdatePostRequest): Promise<PostDTO> {
  return api.patch<PostDTO>(postPath(id), input);
}

/** Deletes the viewer's own post or reply (spec 5.2). Open to unverified users too. */
export function deletePost(id: string): Promise<void> {
  return api.delete<void>(postPath(id));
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
