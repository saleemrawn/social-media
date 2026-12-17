import { POST_IMAGES_FIELD, POST_MAX_IMAGES } from '@odin/shared';
import { AppError } from '../../core/errors.js';
import {
  deleteObjectsSafely,
  getStorage,
  newObjectKey,
  WEBP_CONTENT_TYPE,
} from '../../core/storage/index.js';
import { processImage, type ProcessedImage } from '../../core/uploads/index.js';

/** Post images (spec section 9): checked, processed and stored before the post is saved. */

export const TOO_MANY_IMAGES = `Attach at most ${POST_MAX_IMAGES} images`;

/** Larger images are scaled down to fit inside this square; smaller ones are never enlarged. */
const MAX_SIDE_PX = 2048;

/** An image as the client sent it, with its alt text (already trimmed). */
export interface ImageUpload {
  readonly upload: Buffer;
  readonly alt: string;
}

/** A stored image, as a PostImage row records it. */
export interface StoredImage {
  readonly key: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly position: number;
}

/** 400 VALIDATION_ERROR on the `images` field, the shape `validate` uses for other fields. */
export function invalidImages(message: string): AppError {
  return new AppError('VALIDATION_ERROR', 'Invalid request', [
    { field: POST_IMAGES_FIELD, message },
  ]);
}

function processPostImage(upload: Buffer, position: number): Promise<ProcessedImage> {
  const name = `Image ${position + 1}`;
  return processImage(upload, {
    resize: (image) =>
      image.resize(MAX_SIDE_PX, MAX_SIDE_PX, { fit: 'inside', withoutEnlargement: true }),
    invalidType: () => invalidImages(`${name} must be a JPEG, PNG or WebP image`),
    unreadable: () => invalidImages(`${name} could not be read`),
  });
}

/**
 * Processes every image before any is stored, so a bad one stores nothing. One at a time, so the
 * error names the first bad image and at most one decode runs per request.
 */
async function processAll(
  images: readonly ImageUpload[],
  firstPosition: number,
): Promise<ProcessedImage[]> {
  const processed: ProcessedImage[] = [];
  for (const [index, { upload }] of images.entries()) {
    processed.push(await processPostImage(upload, firstPosition + index));
  }
  return processed;
}

/**
 * Processes and stores images for a post under fresh keys, in order, the first at
 * `firstPosition` (after the images an edit keeps). If storing one fails, those already stored
 * are deleted before the error is passed on.
 */
export async function storePostImages(
  authorId: string,
  images: readonly ImageUpload[],
  firstPosition = 0,
): Promise<StoredImage[]> {
  const processed = await processAll(images, firstPosition);
  const stored: StoredImage[] = [];
  try {
    for (const [index, { data, width, height }] of processed.entries()) {
      const key = newObjectKey('posts', authorId);
      await getStorage().putObject(key, data, WEBP_CONTENT_TYPE);
      const alt = images[index]?.alt ?? '';
      stored.push({ key, width, height, alt, position: firstPosition + index });
    }
  } catch (error) {
    await deletePostImages(stored);
    throw error;
  }
  return stored;
}

/** Deletes stored images once the change that dropped them has committed (logged on failure). */
export async function deletePostImages(images: readonly { key: string }[]): Promise<void> {
  if (images.length > 0) await deleteObjectsSafely(images.map(({ key }) => key));
}
