import { describe, expect, test } from 'vitest';
import { AppError, toErrorBody } from './errors.js';

describe('AppError', () => {
  test.each([
    ['VALIDATION_ERROR', 400],
    ['UNAUTHORIZED', 401],
    ['FORBIDDEN', 403],
    ['ACCOUNT_DEACTIVATED', 403],
    ['EMAIL_NOT_VERIFIED', 403],
    ['INVALID_RESET_TOKEN', 400],
    ['INVALID_VERIFICATION_TOKEN', 400],
    ['NOT_FOUND', 404],
    ['CONFLICT', 409],
    ['RATE_LIMITED', 429],
    ['INTERNAL_ERROR', 500],
  ] as const)('maps %s to HTTP %i', (code, status) => {
    expect(new AppError(code, 'msg').status).toBe(status);
  });

  test('keeps the message and details', () => {
    const error = new AppError('VALIDATION_ERROR', 'Bad input', [{ field: 'a', message: 'b' }]);

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Bad input');
    expect(error.details).toEqual([{ field: 'a', message: 'b' }]);
  });
});

describe('toErrorBody', () => {
  test('builds the error envelope', () => {
    expect(toErrorBody(new AppError('NOT_FOUND', 'Post not found'))).toEqual({
      error: { code: 'NOT_FOUND', message: 'Post not found' },
    });
  });

  test('includes details only when present', () => {
    const body = toErrorBody(new AppError('VALIDATION_ERROR', 'Invalid', []));

    expect(body.error).toHaveProperty('details', []);
  });
});
