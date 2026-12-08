import type { ValidationErrorDetail } from '@odin/shared';
import type { RequestHandler } from 'express';
import { validationResult, type ValidationError } from 'express-validator';
import { AppError } from '../errors.js';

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
