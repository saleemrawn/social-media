import {
  normalizeEmail,
  normalizeUsername,
  validateDisplayName,
  validateEmail,
  validatePassword,
  validateUsername,
} from '@odin/shared';
import { body } from 'express-validator';
import { sharedRule } from '../../core/middleware/validate.js';

/** A present string field; later rules in the chain can assume `typeof value === 'string'`. */
function stringField(field: string, label: string) {
  return body(field)
    .exists()
    .withMessage(`${label} is required`)
    .bail()
    .isString()
    .withMessage(`${label} must be a string`)
    .bail();
}

export const registerValidators = [
  stringField('username', 'Username')
    .customSanitizer(normalizeUsername)
    .custom(sharedRule(validateUsername)),
  stringField('email', 'Email').customSanitizer(normalizeEmail).custom(sharedRule(validateEmail)),
  stringField('password', 'Password').custom(sharedRule(validatePassword)),
  stringField('displayName', 'Display name').trim().custom(sharedRule(validateDisplayName)),
];

/** Login only checks presence: password rules are not revealed or enforced at sign-in. */
export const loginValidators = [
  stringField('identifier', 'Username or email')
    .trim()
    .notEmpty()
    .withMessage('Username or email is required'),
  stringField('password', 'Password').notEmpty().withMessage('Password is required'),
];
