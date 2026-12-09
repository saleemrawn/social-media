import { describe, expect, test } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { isRecordNotFound, isUniqueViolation } from './db.js';

function knownError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('failed', { code, clientVersion: 'test' });
}

describe('Prisma error helpers', () => {
  test('isUniqueViolation recognises P2002 only', () => {
    expect(isUniqueViolation(knownError('P2002'))).toBe(true);
    expect(isUniqueViolation(knownError('P2025'))).toBe(false);
    expect(isUniqueViolation(new Error('P2002'))).toBe(false);
  });

  test('isRecordNotFound recognises P2025 only', () => {
    expect(isRecordNotFound(knownError('P2025'))).toBe(true);
    expect(isRecordNotFound(knownError('P2002'))).toBe(false);
    expect(isRecordNotFound(undefined)).toBe(false);
  });
});
