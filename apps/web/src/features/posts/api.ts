import {
  POST_DESCRIBE_IMAGES_FIELD,
  POST_IMAGE_ALT_FIELD,
  POST_IMAGES_FIELD,
  POST_REMOVE_IMAGES_FIELD,
} from '@odin/shared';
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

/** An image to attach to a post, with its alt text (empty for none). */
export interface PostImageInput {
  file: File;
  alt: string;
}

/** Adds each new image with its alt text to a multipart body (spec section 9). */
function appendImages(body: FormData, images: readonly PostImageInput[]): FormData {
  images.forEach(({ file, alt }, index) => {
    body.append(`${POST_IMAGE_ALT_FIELD}[${index}]`, alt);
    body.append(POST_IMAGES_FIELD, file);
  });
  return body;
}

function createForm({ content, parentId }: CreatePostRequest): FormData {
  const body = new FormData();
  body.append('content', content);
  if (parentId !== undefined) body.append('parentId', parentId);
  return body;
}

function updateForm({
  content,
  removeImages = [],
  describeImages = [],
}: UpdatePostRequest): FormData {
  const body = new FormData();
  body.append('content', content);
  removeImages.forEach((id, index) => {
    body.append(`${POST_REMOVE_IMAGES_FIELD}[${index}]`, id);
  });
  describeImages.forEach(({ id, alt }, index) => {
    body.append(`${POST_DESCRIBE_IMAGES_FIELD}[${index}][id]`, id);
    body.append(`${POST_DESCRIBE_IMAGES_FIELD}[${index}][alt]`, alt);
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
  const body = images.length === 0 ? input : appendImages(createForm(input), images);
  return api.post<PostDTO>('/posts', body);
}

/**
 * Edits the viewer's own post or reply (spec 5.2): its text, and the images it removes, describes
 * or adds; the others stay. Verified users only (spec 5.10). With new images it goes as
 * multipart, else as JSON.
 */
export function updatePost(
  id: string,
  input: UpdatePostRequest,
  images: readonly PostImageInput[] = [],
): Promise<PostDTO> {
  const body = images.length === 0 ? input : appendImages(updateForm(input), images);
  return api.patch<PostDTO>(postPath(id), body);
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
