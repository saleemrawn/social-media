import { describe, expect, test } from 'vitest';
import {
  EMAIL_MAX_LENGTH,
  PASSWORD_MAX_BYTES,
  normalizeEmail,
  passwordByteLength,
  validateEmail,
  validatePassword,
} from './auth.js';

describe('validatePassword', () => {
  test('accepts 8 characters', () => {
    expect(validatePassword('abcdefgh')).toBeNull();
  });

  test('rejects an empty password', () => {
    expect(validatePassword('')).toBe('Password is required');
  });

  test('rejects fewer than 8 characters', () => {
    expect(validatePassword('abcdefg')).toMatch(/at least 8 characters/);
  });

  test('accepts exactly 72 bytes', () => {
    expect(validatePassword('a'.repeat(PASSWORD_MAX_BYTES))).toBeNull();
  });

  test('rejects more than 72 bytes, measuring UTF-8 bytes rather than characters', () => {
    // 24 emoji = 24 characters but 96 bytes
    const password = '😀'.repeat(24);
    expect(passwordByteLength(password)).toBe(96);
    expect(validatePassword(password)).toMatch(/too long/);
  });
});

describe('normalizeEmail', () => {
  test('trims and lowercases', () => {
    expect(normalizeEmail('  Alice@Example.COM ')).toBe('alice@example.com');
  });
});

describe('validateEmail', () => {
  test('accepts a plausible address', () => {
    expect(validateEmail('alice@example.com')).toBeNull();
  });

  test('rejects an empty value', () => {
    expect(validateEmail(' ')).toBe('Email is required');
  });

  test.each(['alice', 'alice@', '@example.com', 'a b@example.com', 'alice@example'])(
    'rejects %s',
    (email) => {
      expect(validateEmail(email)).toBe('Enter a valid email address');
    },
  );

  test('rejects addresses over the maximum length', () => {
    const local = 'a'.repeat(EMAIL_MAX_LENGTH);
    expect(validateEmail(`${local}@example.com`)).toBe('Email is too long');
  });
});
