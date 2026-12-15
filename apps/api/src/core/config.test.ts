import { describe, expect, test } from 'vitest';
import { ConfigError, loadConfig, parseDuration, parseRateLimit } from './config.js';

const SECRET = 'x'.repeat(32);

function baseEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://localhost/odin',
    DATABASE_URL_TEST: 'postgresql://localhost/odin_test',
    JWT_ACCESS_SECRET: SECRET,
    ...overrides,
  };
}

describe('parseDuration', () => {
  test.each([
    ['500ms', 500],
    ['45s', 45_000],
    ['15m', 900_000],
    ['24h', 86_400_000],
    ['30d', 2_592_000_000],
  ])('parses %s', (input, expected) => {
    expect(parseDuration(input)).toBe(expected);
  });

  test.each(['', '15', 'm', '1.5h', '-5m', '10w'])('rejects %j', (input) => {
    expect(parseDuration(input)).toBeNull();
  });
});

describe('parseRateLimit', () => {
  test.each([
    ['5/15m', { limit: 5, windowMs: 900_000 }],
    ['300/1h', { limit: 300, windowMs: 3_600_000 }],
    [' 10 / 30s ', { limit: 10, windowMs: 30_000 }],
  ])('parses %j', (input, expected) => {
    expect(parseRateLimit(input)).toEqual(expected);
  });

  test.each(['', '5', '5/', '/15m', '0/15m', '-1/15m', '1.5/15m', '5/0m', '5/15', 'five/15m'])(
    'rejects %j',
    (input) => {
      expect(parseRateLimit(input)).toBeNull();
    },
  );
});

describe('loadConfig', () => {
  test('applies the documented defaults', () => {
    const config = loadConfig(baseEnv());

    expect(config).toMatchObject({
      nodeEnv: 'development',
      port: 3000,
      appUrl: 'http://localhost:5173',
      databaseUrl: 'postgresql://localhost/odin',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlDays: 30,
      mailFrom: 'Odin <no-reply@odin.local>',
      resetTokenTtlMs: 30 * 60_000,
      verifyTokenTtlMs: 24 * 3_600_000,
      smtp: { host: 'localhost', port: 1025, secure: false, user: undefined, pass: undefined },
    });
    expect(config.uploadDir).toMatch(/uploads$/);
    expect(config.trustProxy).toBe(0);
  });

  test('applies the rate limits from spec section 10 by default', () => {
    const minutes = (n: number) => n * 60_000;
    const hours = (n: number) => n * 3_600_000;

    expect(loadConfig(baseEnv()).rateLimits).toEqual({
      login: { limit: 5, windowMs: minutes(15) },
      reactivate: { limit: 5, windowMs: minutes(15) },
      register: { limit: 5, windowMs: hours(1) },
      forgotPasswordEmail: { limit: 3, windowMs: hours(1) },
      forgotPasswordIp: { limit: 10, windowMs: hours(1) },
      resetPassword: { limit: 10, windowMs: minutes(15) },
      verifyEmail: { limit: 10, windowMs: minutes(15) },
      refresh: { limit: 60, windowMs: minutes(15) },
      posts: { limit: 30, windowMs: minutes(15) },
      likesFollows: { limit: 120, windowMs: minutes(15) },
      avatar: { limit: 10, windowMs: hours(1) },
      emailChange: { limit: 5, windowMs: hours(1) },
      emailResend: { limit: 3, windowMs: hours(1) },
      global: { limit: 300, windowMs: minutes(15) },
    });
  });

  test('reads rate limit and proxy overrides from the environment', () => {
    const config = loadConfig(
      baseEnv({ RATE_LIMIT_LOGIN: '20/1m', RATE_LIMIT_GLOBAL: '1000/1h', TRUST_PROXY: '1' }),
    );

    expect(config.rateLimits.login).toEqual({ limit: 20, windowMs: 60_000 });
    expect(config.rateLimits.global).toEqual({ limit: 1000, windowMs: 3_600_000 });
    expect(config.trustProxy).toBe(1);
  });

  test('uses DATABASE_URL_TEST in the test environment', () => {
    const config = loadConfig(baseEnv({ NODE_ENV: 'test' }));

    expect(config.databaseUrl).toBe('postgresql://localhost/odin_test');
    expect(config.isTest).toBe(true);
  });

  test('reads overrides from the environment', () => {
    const config = loadConfig(
      baseEnv({ PORT: '4000', SMTP_SECURE: 'true', SMTP_USER: 'u', SMTP_PASS: 'p' }),
    );

    expect(config.port).toBe(4000);
    expect(config.smtp).toMatchObject({ secure: true, user: 'u', pass: 'p' });
  });

  test('returns a frozen object', () => {
    const config = loadConfig(baseEnv());

    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.smtp)).toBe(true);
    expect(Object.isFrozen(config.rateLimits)).toBe(true);
    expect(Object.isFrozen(config.rateLimits.login)).toBe(true);
  });

  test('reports every problem at once', () => {
    const env = baseEnv({
      NODE_ENV: 'staging',
      DATABASE_URL: undefined,
      JWT_ACCESS_SECRET: 'short',
      PORT: 'abc',
      ACCESS_TOKEN_TTL: 'soon',
      SMTP_SECURE: 'maybe',
      RATE_LIMIT_POSTS: 'lots',
      TRUST_PROXY: '-1',
    });

    expect(() => loadConfig(env)).toThrow(ConfigError);
    try {
      loadConfig(env);
    } catch (error) {
      const message = (error as Error).message;
      for (const key of [
        'NODE_ENV',
        'DATABASE_URL',
        'JWT_ACCESS_SECRET',
        'PORT',
        'ACCESS_TOKEN_TTL',
        'SMTP_SECURE',
        'RATE_LIMIT_POSTS',
        'TRUST_PROXY',
      ]) {
        expect(message).toContain(key);
      }
    }
  });

  describe('storage (spec section 9)', () => {
    const S3_ENV = Object.freeze({
      STORAGE_DRIVER: 's3',
      S3_ENDPOINT: 'https://project-ref.storage.supabase.co/storage/v1/s3',
      S3_BUCKET: 'odin-media',
      S3_ACCESS_KEY_ID: 'key-id',
      S3_SECRET_ACCESS_KEY: 'secret',
      STORAGE_PUBLIC_URL: 'https://project-ref.supabase.co/storage/v1/object/public/odin-media/',
    });

    test('uses the local driver by default', () => {
      expect(loadConfig(baseEnv()).storage).toEqual({ driver: 'local' });
    });

    test('reads the S3 settings, with the region and path style defaulted', () => {
      const config = loadConfig(baseEnv(S3_ENV));

      expect(config.storage).toEqual({
        driver: 's3',
        endpoint: 'https://project-ref.storage.supabase.co/storage/v1/s3',
        region: 'auto',
        bucket: 'odin-media',
        accessKeyId: 'key-id',
        secretAccessKey: 'secret',
        forcePathStyle: false,
        publicUrl: 'https://project-ref.supabase.co/storage/v1/object/public/odin-media',
      });
      expect(Object.isFrozen(config.storage)).toBe(true);
    });

    test('takes an explicit region and path style', () => {
      const config = loadConfig(
        baseEnv({ ...S3_ENV, S3_REGION: 'eu-west-2', S3_FORCE_PATH_STYLE: 'true' }),
      );

      expect(config.storage).toMatchObject({ region: 'eu-west-2', forcePathStyle: true });
    });

    test('reports every missing S3 setting at once', () => {
      const env = baseEnv({ STORAGE_DRIVER: 's3' });

      expect(() => loadConfig(env)).toThrow(ConfigError);
      try {
        loadConfig(env);
      } catch (error) {
        const message = (error as Error).message;
        for (const key of [
          'S3_ENDPOINT',
          'S3_BUCKET',
          'S3_ACCESS_KEY_ID',
          'S3_SECRET_ACCESS_KEY',
          'STORAGE_PUBLIC_URL',
        ]) {
          expect(message).toContain(key);
        }
      }
    });

    test.each([
      ['STORAGE_DRIVER', 'disk'],
      ['S3_ENDPOINT', 'not a url'],
      ['STORAGE_PUBLIC_URL', 'ftp://media.example.com'],
      ['S3_FORCE_PATH_STYLE', 'yes'],
    ])('rejects %s=%j', (key, value) => {
      expect(() => loadConfig(baseEnv({ ...S3_ENV, [key]: value }))).toThrow(key);
    });
  });

  test('requires DATABASE_URL_TEST when running tests', () => {
    expect(() => loadConfig(baseEnv({ NODE_ENV: 'test', DATABASE_URL_TEST: undefined }))).toThrow(
      /DATABASE_URL_TEST/,
    );
  });
});
