import { describe, expect, test } from 'vitest';
import {
  AVATAR_MAX_BYTES,
  AVATAR_MIME_TYPES,
  BIO_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
  RESERVED_USERNAMES,
  USERNAME_MAX_LENGTH,
  isReservedUsername,
  normalizeUsername,
  validateAvatarFile,
  validateBio,
  validateDisplayName,
  validateUsername,
} from './users.js';

describe('normalizeUsername', () => {
  test('trims and lowercases', () => {
    expect(normalizeUsername('  Alice_01 ')).toBe('alice_01');
  });
});

describe('isReservedUsername', () => {
  test.each(['login', 'settings', 'api', 'me', 'ADMIN'])('treats %s as reserved', (name) => {
    expect(isReservedUsername(name)).toBe(true);
  });

  test('allows ordinary names', () => {
    expect(isReservedUsername('alice')).toBe(false);
  });

  test('includes every route segment from the spec', () => {
    expect(RESERVED_USERNAMES).toEqual(
      expect.arrayContaining(['forgot-password', 'verify-email', 'uploads', 'post']),
    );
  });
});

describe('validateUsername', () => {
  test('accepts a valid username', () => {
    expect(validateUsername('alice_99')).toBeNull();
  });

  test('accepts mixed case because usernames are normalised to lowercase', () => {
    expect(validateUsername('Alice')).toBeNull();
  });

  test('rejects an empty value', () => {
    expect(validateUsername('   ')).toBe('Username is required');
  });

  test('rejects names shorter than 3 characters', () => {
    expect(validateUsername('ab')).toMatch(/3–15 characters/);
  });

  test('rejects names longer than the maximum', () => {
    expect(validateUsername('a'.repeat(USERNAME_MAX_LENGTH + 1))).toMatch(/3–15 characters/);
  });

  test('rejects characters outside [a-z0-9_]', () => {
    expect(validateUsername('al.ice')).toMatch(/letters, numbers and underscores/);
  });

  test('rejects reserved names', () => {
    expect(validateUsername('search')).toBe('That username is not available');
  });
});

describe('validateDisplayName', () => {
  test('accepts a normal name', () => {
    expect(validateDisplayName('Alice Liddell')).toBeNull();
  });

  test('rejects a blank name', () => {
    expect(validateDisplayName('  ')).toBe('Display name is required');
  });

  test('counts code points when checking the maximum', () => {
    expect(validateDisplayName('😀'.repeat(DISPLAY_NAME_MAX_LENGTH))).toBeNull();
    expect(validateDisplayName('a'.repeat(DISPLAY_NAME_MAX_LENGTH + 1))).toMatch(/50 characters/);
  });
});

describe('validateBio', () => {
  test('accepts an empty bio', () => {
    expect(validateBio('')).toBeNull();
  });

  test('rejects a bio over the limit', () => {
    expect(validateBio('a'.repeat(BIO_MAX_LENGTH + 1))).toMatch(/160 characters/);
  });
});

describe('validateAvatarFile', () => {
  test.each(AVATAR_MIME_TYPES)('accepts a %s image', (type) => {
    expect(validateAvatarFile({ type, size: 1024 })).toBeNull();
  });

  test('rejects another type', () => {
    expect(validateAvatarFile({ type: 'image/gif', size: 1024 })).toBe(
      'Avatar must be a JPEG, PNG or WebP image',
    );
  });

  test('accepts a file of exactly the maximum size', () => {
    expect(validateAvatarFile({ type: 'image/png', size: AVATAR_MAX_BYTES })).toBeNull();
  });

  test('rejects a file one byte over the maximum', () => {
    expect(validateAvatarFile({ type: 'image/png', size: AVATAR_MAX_BYTES + 1 })).toBe(
      'Avatar must be at most 2 MB',
    );
  });
});
