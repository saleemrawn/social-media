import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, toErrorBody } from '../errors.js';

/** Errors raised by express.json() carry a `type` such as `entity.parse.failed`. */
function isBodyParserError(error: unknown): error is { type: string; status: number } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    typeof error.type === 'string' &&
    error.type.startsWith('entity.')
  );
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (isBodyParserError(error)) {
    const message =
      error.type === 'entity.parse.failed' ? 'Malformed JSON body' : 'Invalid request body';
    return new AppError('VALIDATION_ERROR', message);
  }
  return new AppError('INTERNAL_ERROR', 'Something went wrong');
}

export const notFoundHandler: RequestHandler = () => {
  throw new AppError('NOT_FOUND', 'Route not found');
};

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const appError = toAppError(error);
  if (appError.status >= 500) {
    console.error(`[${req.method} ${req.originalUrl}] unhandled error`, error);
  }
  res.status(appError.status).json(toErrorBody(appError));
};
