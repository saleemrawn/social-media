import {
  POST_IMAGE_ALT_FIELD,
  POST_MAX_IMAGES,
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
 * An edit keeps the images, so only the service knows whether empty text is allowed: the chain
 * checks the length, and `updatePost` refuses empty text on a post without images.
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
    body(`${POST_IMAGE_ALT_FIELD}.*`)
      .isString()
      .withMessage('Description must be a string')
      .bail()
      .trim()
      .custom(sharedRule(validateImageAlt)),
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

export const updatePostValidators = [postIdParam(), editedContentField()];
