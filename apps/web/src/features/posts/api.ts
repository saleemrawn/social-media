import type { CreatePostRequest, PostDTO } from '@odin/shared';
import { api } from '@/shared/api';

/** A top-level post, or a reply when `parentId` is set. Verified users only (spec 5.10). */
export function createPost(input: CreatePostRequest): Promise<PostDTO> {
  return api.post<PostDTO>('/posts', input);
}
