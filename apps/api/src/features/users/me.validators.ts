import { validateBio, validateDisplayName, type UpdateMeRequest } from '@odin/shared';
import type { RequestHandler } from 'express';
import { body, matchedData } from 'express-validator';
import { sharedRule } from '../../core/middleware/validate.js';
import { AppError } from '../../core/errors.js';
import { currentPasswordField, usernameField } from '../auth/index.js';

const NO_UPDATE_FIELD_MESSAGE = 'Provide displayName, bio or isPrivate';

/** An optional string setting, trimmed and checked with its shared rule when present. */
function optionalText(field: string, label: string, check: (value: string) => string | null) {
  return body(field)
    .optional()
    .isString()
    .withMessage(`${label} must be a string`)
    .bail()
    .trim()
    .custom(sharedRule(check));
}

/** PATCH /me. `.optional()` only skips absent fields, so `null` is rejected like any non-string. */
export const updateMeValidators = [
  optionalText('displayName', 'Display name', validateDisplayName),
  optionalText('bio', 'Bio', validateBio),
  body('isPrivate')
    .optional()
    .isBoolean({ strict: true })
    .withMessage('Private must be true or false'),
];

/**
 * Runs after `validate`: a PATCH with no known setting (`{}`, or only unknown fields) is a 400.
 * Not a `body()` chain, because that would put the whole raw body into `matchedData`.
 */
export const requireUpdateField: RequestHandler = (req, _res, next) => {
  if (Object.keys(matchedData<UpdateMeRequest>(req)).length > 0) {
    next();
    return;
  }
  throw new AppError('VALIDATION_ERROR', 'Invalid request', [
    { field: 'body', message: NO_UPDATE_FIELD_MESSAGE },
  ]);
};

/** PATCH /me/username: the register rules for the name, plus the current password. */
export const changeUsernameValidators = [usernameField(), currentPasswordField()];

/** POST /me/deactivate */
export const deactivateValidators = [currentPasswordField()];
