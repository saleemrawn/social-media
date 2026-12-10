import type { ValidationErrorDetail } from '@odin/shared';
import type { RequestHandler } from 'express';
import {
  body,
  validationResult,
  type CustomValidator,
  type ValidationError,
} from 'express-validator';
import { AppError } from '../errors.js';

/** A `packages/shared` form check: returns an error message, or null when the value is valid. */
export type SharedValidator = (value: string) => string | null;

/** Adapts a shared form check to express-validator's `.custom()`, so API and web share one rule. */
export function sharedRule(check: SharedValidator): CustomValidator {
  return (value: string) => {
    const problem = check(value);
    if (problem) throw new Error(problem);
    return true;
  };
}

/** A required string body field; later rules in the chain can assume `typeof value === 'string'`. */
export function requiredString(field: string, label: string) {
  return body(field)
    .exists()
    .withMessage(`${label} is required`)
    .bail()
    .isString()
    .withMessage(`${label} must be a string`)
    .bail();
}

function toDetail(error: ValidationError): ValidationErrorDetail {
  const field = error.type === 'field' ? error.path : error.type;
  return { field, message: String(error.msg) };
}

/** Runs after a route's express-validator chains; fails with 400 VALIDATION_ERROR. */
export const validate: RequestHandler = (req, _res, next) => {
  const result = validationResult(req);
  if (result.isEmpty()) {
    next();
    return;
  }
  const details = result.array({ onlyFirstError: true }).map(toDetail);
  throw new AppError('VALIDATION_ERROR', 'Invalid request', details);
};
