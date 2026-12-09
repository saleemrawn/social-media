import { USER_SEARCH_QUERY_MAX_LENGTH, normalizeUsername } from '@odin/shared';
import { param, query } from 'express-validator';

const SEARCH_QUERY_MESSAGE = `Search query must be 1–${USER_SEARCH_QUERY_MAX_LENGTH} characters`;

/**
 * `:username`, normalised like stored usernames. There is no format check: a name that can't exist
 * simply isn't found, so the response is the same 404 as for an unknown user.
 */
export function usernameParam() {
  return param('username').customSanitizer((value: string) => normalizeUsername(value));
}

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
