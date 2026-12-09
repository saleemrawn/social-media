import { validatePostContent } from '@odin/shared';
import { body, param } from 'express-validator';
import { sharedRule } from '../../core/middleware/validate.js';

/** Content is stored trimmed: 1–280 code points (spec section 4). */
function contentField() {
  return body('content')
    .exists()
    .withMessage('Post content is required')
    .bail()
    .isString()
    .withMessage('Post content must be a string')
    .bail()
    .trim()
    .custom(sharedRule(validatePostContent));
}

export function postIdParam() {
  return param('id').isUUID().withMessage('Invalid post id');
}

export const createPostValidators = [
  contentField(),
  // null means "no parent", like PostDTO.parentId. isUUID alone would accept an array of UUIDs.
  body('parentId')
    .optional({ values: 'null' })
    .isString()
    .withMessage('Invalid parent post id')
    .bail()
    .isUUID()
    .withMessage('Invalid parent post id'),
];

export const updatePostValidators = [postIdParam(), contentField()];
