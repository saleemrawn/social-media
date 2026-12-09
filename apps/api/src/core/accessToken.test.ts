import jwt from 'jsonwebtoken';
import { describe, expect, test } from 'vitest';
import {
  ACCESS_TOKEN_ALGORITHM,
  signAccessToken,
  userIdFromPayload,
  verifyAccessToken,
} from './accessToken.js';
import { config } from './config.js';

const USER_ID = '7b1e4f5c-2d3a-4b6c-8d9e-0f1a2b3c4d5e';

describe('signAccessToken', () => {
  test('signs { sub } with HS256 and the configured expiry', () => {
    const token = signAccessToken(USER_ID);
    const decoded = jwt.decode(token, { complete: true });

    expect(decoded?.header.alg).toBe(ACCESS_TOKEN_ALGORITHM);
    expect(ACCESS_TOKEN_ALGORITHM).toBe('HS256');
    expect(decoded?.payload).toMatchObject({ sub: USER_ID });
    const { iat = 0, exp = 0 } = decoded?.payload as jwt.JwtPayload;
    expect(exp - iat).toBe(config.accessTokenTtlSeconds);
  });
});

describe('verifyAccessToken', () => {
  test('returns the user id from a valid token', () => {
    expect(verifyAccessToken(signAccessToken(USER_ID))).toBe(USER_ID);
  });

  test('returns null for a token signed with another secret', () => {
    const token = jwt.sign({ sub: USER_ID }, 'x'.repeat(40), { algorithm: 'HS256' });

    expect(verifyAccessToken(token)).toBeNull();
  });

  test('returns null for an expired token', () => {
    const token = jwt.sign({ sub: USER_ID }, config.jwtAccessSecret, {
      algorithm: 'HS256',
      expiresIn: -10,
    });

    expect(verifyAccessToken(token)).toBeNull();
  });

  test('returns null for an unsigned (alg: none) token', () => {
    const token = jwt.sign({ sub: USER_ID }, '', { algorithm: 'none' });

    expect(verifyAccessToken(token)).toBeNull();
  });

  test('returns null when sub is missing or not a UUID', () => {
    const noSub = jwt.sign({ foo: 'bar' }, config.jwtAccessSecret, { algorithm: 'HS256' });
    const badSub = jwt.sign({ sub: 'not-a-uuid' }, config.jwtAccessSecret, { algorithm: 'HS256' });

    expect(verifyAccessToken(noSub)).toBeNull();
    expect(verifyAccessToken(badSub)).toBeNull();
  });

  test('returns null for garbage input', () => {
    expect(verifyAccessToken('not.a.jwt')).toBeNull();
    expect(verifyAccessToken('')).toBeNull();
  });
});

describe('userIdFromPayload', () => {
  test('returns a UUID sub', () => {
    expect(userIdFromPayload({ sub: USER_ID })).toBe(USER_ID);
  });

  test.each([
    ['a missing sub', {}],
    ['a non-UUID sub', { sub: 'alice' }],
    ['a non-string sub', { sub: 42 }],
    ['a string payload', 'just-a-string'],
  ])('returns null for %s', (_label, payload) => {
    expect(userIdFromPayload(payload)).toBeNull();
  });
});
