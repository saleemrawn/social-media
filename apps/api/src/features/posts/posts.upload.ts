import {
  BYTES_PER_MB,
  POST_IMAGE_MAX_BYTES,
  POST_IMAGES_FIELD,
  POST_MAX_IMAGES,
} from '@odin/shared';
import { multipartParser } from '../../core/uploads/index.js';
import { invalidImages } from './posts.images.js';

/** `content`, `parentId` and one `alt[i]` per image (spec section 9). */
const MAX_TEXT_FIELDS = 2 + POST_MAX_IMAGES;

/**
 * Parses a multipart POST /posts: up to 4 images in `images`, in memory, plus the text fields
 * into `req.body` for the validators. A JSON post passes through untouched.
 */
export const postImagesUpload = multipartParser({
  fileField: POST_IMAGES_FIELD,
  maxFiles: POST_MAX_IMAGES,
  maxFileBytes: POST_IMAGE_MAX_BYTES,
  maxFields: MAX_TEXT_FIELDS,
  messages: Object.freeze({
    LIMIT_FILE_SIZE: `Each image must be at most ${POST_IMAGE_MAX_BYTES / BYTES_PER_MB} MB`,
    LIMIT_FILE_COUNT: `Attach at most ${POST_MAX_IMAGES} images`,
    LIMIT_UNEXPECTED_FILE: `Attach at most ${POST_MAX_IMAGES} images, in the "${POST_IMAGES_FIELD}" field`,
    LIMIT_FIELD_COUNT: 'Too many fields',
    LIMIT_PART_COUNT: 'Too many fields',
    LIMIT_FIELD_VALUE: 'A field is too long',
  }),
  invalid: invalidImages,
});
