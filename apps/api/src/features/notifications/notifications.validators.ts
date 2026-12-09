import { NOTIFICATION_READ_IDS_MAX } from '@odin/shared';
import { body } from 'express-validator';

const IDS_MESSAGE = `ids must be a list of 1 to ${NOTIFICATION_READ_IDS_MAX} notification ids`;
const ID_MESSAGE = 'Invalid notification id';

/** `{ ids? }`: omitting `ids` marks everything read, so an empty list is rejected as ambiguous. */
export const markReadValidators = [
  body('ids')
    .optional()
    .isArray({ min: 1, max: NOTIFICATION_READ_IDS_MAX })
    .withMessage(IDS_MESSAGE),
  // isString first: isUUID alone checks a nested array element by element.
  body('ids.*')
    .optional()
    .isString()
    .withMessage(ID_MESSAGE)
    .bail()
    .isUUID()
    .withMessage(ID_MESSAGE),
];
