import { describe, expect, test } from 'vitest';
import {
  EMAIL_MAX_LENGTH,
  PASSWORD_MAX_BYTES,
  PASSWORD_RULES_MESSAGE,
  SAME_PASSWORD_MESSAGE,
  normalizeEmail,
  passwordByteLength,
  validateEmail,
  validateNewPassword,
  validatePassword,
  validatePasswordConfirmation,
} from './auth.js';

describe('validatePassword', () => {
  test('accepts 8 characters with a lowercase and an uppercase letter, a digit and a symbol', () => {
    expect(validatePassword('Abcdef1!')).toBeNull();
  });

  test('rejects an empty password', () => {
    expect(validatePassword('')).toBe('Password is required');
  });

  test('rejects fewer than 8 characters', () => {
    expect(validatePassword('Abcde1!')).toMatch(/at least 8 characters/);
  });

  test('accepts exactly 72 bytes', () => {
    expect(validatePassword('Aa1!'.repeat(PASSWORD_MAX_BYTES / 4))).toBeNull();
  });

  test.each([
    ['a lowercase letter', 'ABCDEF1!'],
    ['an uppercase letter', 'abcdef1!'],
    ['a digit', 'Abcdefg!'],
    ['a symbol', 'Abcdefg1'],
  ])('rejects a password without %s', (_missing, password) => {
    expect(validatePassword(password)).toBe(PASSWORD_RULES_MESSAGE);
  });

  test('counts a space as a symbol', () => {
    expect(validatePassword('Correct horse 1')).toBeNull();
  });

  test('accepts letters and digits outside ASCII', () => {
    expect(validatePassword('Écrire١٢٣?')).toBeNull();
  });

  test('reports a short password before a missing character class', () => {
    expect(validatePassword('abc')).toMatch(/at least 8 characters/);
  });

  test('rejects more than 72 bytes, measuring UTF-8 bytes rather than characters', () => {
    // 24 emoji = 24 characters but 96 bytes
    const password = '😀'.repeat(24);
    expect(passwordByteLength(password)).toBe(96);
    expect(validatePassword(password)).toMatch(/too long/);
  });
});

describe('validateNewPassword', () => {
  test('accepts a valid password that differs from the current one', () => {
    expect(validateNewPassword('New-password1', 'Old-password1')).toBeNull();
  });

  test('applies the normal password rules first', () => {
    expect(validateNewPassword('short', 'Old-password1')).toMatch(/at least 8 characters/);
    expect(validateNewPassword('weak-password', 'weak-password')).toBe(PASSWORD_RULES_MESSAGE);
  });

  test('rejects the current password', () => {
    expect(validateNewPassword('Same-password1', 'Same-password1')).toBe(SAME_PASSWORD_MESSAGE);
  });
});

describe('validatePasswordConfirmation', () => {
  test('accepts a matching confirmation', () => {
    expect(validatePasswordConfirmation('new-password', 'new-password')).toBeNull();
  });

  test('asks for the confirmation when it is empty', () => {
    expect(validatePasswordConfirmation('new-password', '')).toBe('Confirm your new password');
  });

  test('rejects a confirmation that differs', () => {
    expect(validatePasswordConfirmation('new-password', 'new-passw0rd')).toBe(
      "Passwords don't match",
    );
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
