import { codePointLength } from './text.js';

/** Maximum post length, measured in code points after trimming. */
export const POST_MAX_LENGTH = 280;

export function validatePostContent(value: string): string | null {
  const length = codePointLength(value.trim());
  if (length === 0) return 'Post cannot be empty';
  if (length > POST_MAX_LENGTH) return `Post must be at most ${POST_MAX_LENGTH} characters`;
  return null;
}

/** POST /posts: a top-level post, or a reply when `parentId` is set. */
export interface CreatePostRequest {
  content: string;
  parentId?: string;
}

/** PATCH /posts/:id */
export interface UpdatePostRequest {
  content: string;
}
