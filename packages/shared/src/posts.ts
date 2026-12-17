import { BYTES_PER_MB, IMAGE_MIME_TYPES } from './images.js';
import { codePointLength } from './text.js';

/** Maximum post length, measured in code points after trimming. */
export const POST_MAX_LENGTH = 280;
/** Images one post may carry (spec section 9). */
export const POST_MAX_IMAGES = 4;
/** Largest image accepted, before processing. */
export const POST_IMAGE_MAX_BYTES = 5 * BYTES_PER_MB;
/** The multipart field POST /posts reads the images from, in order. */
export const POST_IMAGES_FIELD = 'images';
/** The multipart text fields holding each image's alt text: `alt[0]` for the first image… */
export const POST_IMAGE_ALT_FIELD = 'alt';
/** PATCH /posts/:id fields for the images already on the post: ids to remove, and new alt text. */
export const POST_REMOVE_IMAGES_FIELD = 'removeImages';
export const POST_DESCRIBE_IMAGES_FIELD = 'describeImages';
/** Longest alt text, measured in code points after trimming. */
export const POST_IMAGE_ALT_MAX_LENGTH = 1000;

/** Text is required unless the post has images (spec 5.2); either way it fits the limit. */
export function validatePostContent(
  value: string,
  { hasImages = false }: { hasImages?: boolean } = {},
): string | null {
  const length = codePointLength(value.trim());
  if (length === 0 && !hasImages) return 'Post cannot be empty';
  if (length > POST_MAX_LENGTH) return `Post must be at most ${POST_MAX_LENGTH} characters`;
  return null;
}

/** POST /posts: a top-level post, or a reply when `parentId` is set. */
export interface CreatePostRequest {
  content: string;
  parentId?: string;
}

/** New alt text for an image already on the post. */
export interface DescribeImageRequest {
  id: string;
  alt: string;
}

/**
 * PATCH /posts/:id. New images go along as files, as in POST /posts (spec section 9). Images that
 * no field names stay as they are.
 */
export interface UpdatePostRequest {
  content: string;
  /** The ids of the images to remove. */
  removeImages?: string[];
  describeImages?: DescribeImageRequest[];
}

/**
 * A client-side check of a chosen image's declared type and size, before posting it. The API
 * still checks the real type by its magic bytes.
 */
export function validatePostImageFile(file: { type: string; size: number }): string | null {
  if (!IMAGE_MIME_TYPES.includes(file.type)) return 'Images must be JPEG, PNG or WebP';
  if (file.size > POST_IMAGE_MAX_BYTES) {
    return `Each image must be at most ${POST_IMAGE_MAX_BYTES / BYTES_PER_MB} MB`;
  }
  return null;
}

/** An image's alt text is optional, and stored trimmed. */
export function validateImageAlt(value: string): string | null {
  if (codePointLength(value.trim()) > POST_IMAGE_ALT_MAX_LENGTH) {
    return `Description must be at most ${POST_IMAGE_ALT_MAX_LENGTH} characters`;
  }
  return null;
}
