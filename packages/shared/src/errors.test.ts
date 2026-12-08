import { describe, expect, test } from 'vitest';
import { ERROR_CODES, isErrorCode } from './errors.js';

describe('ERROR_CODES', () => {
  test('lists every code from the spec', () => {
    expect(Object.values(ERROR_CODES)).toEqual(
      expect.arrayContaining([
        'VALIDATION_ERROR',
        'UNAUTHORIZED',
        'FORBIDDEN',
        'ACCOUNT_DEACTIVATED',
        'EMAIL_NOT_VERIFIED',
        'INVALID_RESET_TOKEN',
        'INVALID_VERIFICATION_TOKEN',
        'NOT_FOUND',
        'CONFLICT',
        'RATE_LIMITED',
        'INTERNAL_ERROR',
      ]),
    );
  });
});

describe('isErrorCode', () => {
  test('recognises a known code', () => {
    expect(isErrorCode('NOT_FOUND')).toBe(true);
  });

  test('rejects unknown values', () => {
    expect(isErrorCode('NOPE')).toBe(false);
    expect(isErrorCode(42)).toBe(false);
  });
});
