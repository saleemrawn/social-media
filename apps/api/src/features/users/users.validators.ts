import { USER_SEARCH_QUERY_MAX_LENGTH } from '@odin/shared';
import { query } from 'express-validator';

const SEARCH_QUERY_MESSAGE = `Search query must be 1–${USER_SEARCH_QUERY_MAX_LENGTH} characters`;

/** `?q=` for GET /users/search. */
export const searchValidators = [
  query('q')
    .exists()
    .withMessage('Search query is required')
    .bail()
    // A repeated query parameter arrives as an array.
    .not()
    .isArray()
    .withMessage(SEARCH_QUERY_MESSAGE)
    .bail()
    .isString()
    .withMessage(SEARCH_QUERY_MESSAGE)
    .bail()
    .trim()
    .isLength({ min: 1, max: USER_SEARCH_QUERY_MAX_LENGTH })
    .withMessage(SEARCH_QUERY_MESSAGE),
];
