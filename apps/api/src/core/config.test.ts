import { describe, expect, test } from 'vitest';
import { ConfigError, loadConfig, parseDuration } from './config.js';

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
  });

  test('reports every problem at once', () => {
    const env = baseEnv({
      NODE_ENV: 'staging',
      DATABASE_URL: undefined,
      JWT_ACCESS_SECRET: 'short',
      PORT: 'abc',
      ACCESS_TOKEN_TTL: 'soon',
      SMTP_SECURE: 'maybe',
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
      ]) {
        expect(message).toContain(key);
      }
    }
  });

  test('requires DATABASE_URL_TEST when running tests', () => {
    expect(() => loadConfig(baseEnv({ NODE_ENV: 'test', DATABASE_URL_TEST: undefined }))).toThrow(
      /DATABASE_URL_TEST/,
    );
  });
});
