import {
  BYTES_PER_MB,
  POST_IMAGE_MAX_BYTES,
  POST_IMAGES_FIELD,
  POST_MAX_IMAGES,
} from '@odin/shared';
import { multipartParser, type MultipartOptions } from '../../core/uploads/index.js';
import { invalidImages, TOO_MANY_IMAGES } from './posts.images.js';

/** `content`, `parentId` and one `alt[i]` per image (spec section 9). */
const MAX_CREATE_FIELDS = 2 + POST_MAX_IMAGES;
/**
 * `content`, then for each image a new one's `alt[i]`, a `removeImages[i]` and a
 * `describeImages[i]` with its `id` and `alt`.
 */
const MAX_EDIT_FIELDS = 1 + 4 * POST_MAX_IMAGES;

const IMAGE_UPLOAD: Omit<MultipartOptions, 'maxFields'> = Object.freeze({
  fileField: POST_IMAGES_FIELD,
  maxFiles: POST_MAX_IMAGES,
  maxFileBytes: POST_IMAGE_MAX_BYTES,
  messages: Object.freeze({
    LIMIT_FILE_SIZE: `Each image must be at most ${POST_IMAGE_MAX_BYTES / BYTES_PER_MB} MB`,
    LIMIT_FILE_COUNT: TOO_MANY_IMAGES,
    LIMIT_UNEXPECTED_FILE: `${TOO_MANY_IMAGES}, in the "${POST_IMAGES_FIELD}" field`,
    LIMIT_FIELD_COUNT: 'Too many fields',
    LIMIT_PART_COUNT: 'Too many fields',
    LIMIT_FIELD_VALUE: 'A field is too long',
  }),
  invalid: invalidImages,
});

/**
 * Parses a multipart POST /posts: up to 4 images in `images`, in memory, plus the text fields
 * into `req.body` for the validators. A JSON post passes through untouched.
 */
export const postImagesUpload = multipartParser({ ...IMAGE_UPLOAD, maxFields: MAX_CREATE_FIELDS });

/** The same for a multipart PATCH /posts/:id, whose images are the ones the edit adds. */
export const editImagesUpload = multipartParser({ ...IMAGE_UPLOAD, maxFields: MAX_EDIT_FIELDS });
