export const BYTES_PER_MB = 1024 * 1024;

/**
 * The image types an upload may be (spec section 9): avatars and post images. The API checks the
 * real type by the file's bytes, not this label.
 */
export const IMAGE_MIME_TYPES: readonly string[] = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
]);
