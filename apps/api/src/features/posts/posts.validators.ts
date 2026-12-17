import {
  POST_DESCRIBE_IMAGES_FIELD,
  POST_IMAGE_ALT_FIELD,
  POST_MAX_IMAGES,
  POST_REMOVE_IMAGES_FIELD,
  validateImageAlt,
  validatePostContent,
} from '@odin/shared';
import { body, param } from 'express-validator';
import { sharedRule } from '../../core/middleware/validate.js';
import { uploadedFiles } from '../../core/uploads/index.js';

/**
 * Content is stored trimmed: up to 280 code points, and at least one unless the post has images
 * (spec 5.2). A post with images may leave the field out.
 */
function newContentField() {
  return body('content')
    .default('')
    .isString()
    .withMessage('Post content must be a string')
    .bail()
    .trim()
    .custom((value: string, { req }) => {
      const problem = validatePostContent(value, {
        hasImages: uploadedFiles(req).length > 0,
      });
      if (problem) throw new Error(problem);
      return true;
    });
}

/**
 * Only the service knows which images the edited post ends up with, and so whether empty text is
 * allowed: the chain checks the length, and `updatePost` refuses a post left with neither.
 */
function editedContentField() {
  return body('content')
    .exists()
    .withMessage('Post content is required')
    .bail()
    .isString()
    .withMessage('Post content must be a string')
    .bail()
    .trim()
    .custom(sharedRule((value) => validatePostContent(value, { hasImages: true })));
}

/** A description that is there: a string, stored trimmed. */
function altText(field: string) {
  return body(field)
    .isString()
    .withMessage('Description must be a string')
    .bail()
    .trim()
    .custom(sharedRule(validateImageAlt));
}

/** `alt[i]` is the optional alt text of image `i`, stored trimmed (spec section 9). */
function altFields() {
  return [
    body(POST_IMAGE_ALT_FIELD)
      .optional()
      .isArray({ max: POST_MAX_IMAGES })
      .withMessage(`Send at most ${POST_MAX_IMAGES} descriptions`)
      .bail()
      .custom((alt: unknown[], { req }) => {
        if (alt.length > uploadedFiles(req).length) {
          throw new Error('Send at most one description per image');
        }
        return true;
      }),
    altText(`${POST_IMAGE_ALT_FIELD}.*`),
  ];
}

/** An edit names at most the 4 images a post can have. */
function imageList(field: string) {
  return body(field)
    .optional()
    .isArray({ max: POST_MAX_IMAGES })
    .withMessage(`Name at most ${POST_MAX_IMAGES} images`);
}

// isUUID alone would accept an array of UUIDs.
function imageId(field: string) {
  return body(field)
    .isString()
    .withMessage('Invalid image id')
    .bail()
    .isUUID()
    .withMessage('Invalid image id');
}

/** What an edit does to the images already on the post (spec section 9). */
function existingImageFields() {
  return [
    imageList(POST_REMOVE_IMAGES_FIELD),
    imageId(`${POST_REMOVE_IMAGES_FIELD}.*`),
    imageList(POST_DESCRIBE_IMAGES_FIELD),
    imageId(`${POST_DESCRIBE_IMAGES_FIELD}.*.id`),
    altText(`${POST_DESCRIBE_IMAGES_FIELD}.*.alt`),
  ];
}

export function postIdParam() {
  return param('id').isUUID().withMessage('Invalid post id');
}

export const createPostValidators = [
  newContentField(),
  // null means "no parent", like PostDTO.parentId. isUUID alone would accept an array of UUIDs.
  body('parentId')
    .optional({ values: 'null' })
    .isString()
    .withMessage('Invalid parent post id')
    .bail()
    .isUUID()
    .withMessage('Invalid parent post id'),
  ...altFields(),
];

export const updatePostValidators = [
  postIdParam(),
  editedContentField(),
  ...altFields(),
  ...existingImageFields(),
];
