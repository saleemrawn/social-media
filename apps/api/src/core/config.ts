import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const NODE_ENVS = ['development', 'test', 'production'] as const;
type NodeEnv = (typeof NODE_ENVS)[number];

const MIN_JWT_SECRET_LENGTH = 32;
const MS_PER_SECOND = 1000;
const DURATION_UNITS_MS: Readonly<Record<string, number>> = Object.freeze({
  ms: 1,
  s: MS_PER_SECOND,
  m: 60 * MS_PER_SECOND,
  h: 60 * 60 * MS_PER_SECOND,
  d: 24 * 60 * 60 * MS_PER_SECOND,
});
const DURATION_PATTERN = /^(\d+)(ms|s|m|h|d)$/;

const DEFAULTS = Object.freeze({
  NODE_ENV: 'development',
  PORT: '3000',
  APP_URL: 'http://localhost:5173',
  ACCESS_TOKEN_TTL: '15m',
  REFRESH_TOKEN_TTL_DAYS: '30',
  UPLOAD_DIR: './uploads',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  SMTP_SECURE: 'false',
  MAIL_FROM: 'Odin <no-reply@odin.local>',
  RESET_TOKEN_TTL: '30m',
  VERIFY_TOKEN_TTL: '24h',
});

export interface Config {
  readonly nodeEnv: NodeEnv;
  readonly isTest: boolean;
  readonly isProduction: boolean;
  readonly port: number;
  readonly appUrl: string;
  readonly databaseUrl: string;
  readonly jwtAccessSecret: string;
  readonly accessTokenTtlSeconds: number;
  readonly refreshTokenTtlDays: number;
  readonly uploadDir: string;
  readonly smtp: Readonly<{
    host: string;
    port: number;
    user: string | undefined;
    pass: string | undefined;
    secure: boolean;
  }>;
  readonly mailFrom: string;
  readonly resetTokenTtlMs: number;
  readonly verifyTokenTtlMs: number;
}

type Env = Readonly<Record<string, string | undefined>>;

export class ConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid configuration:\n  - ${problems.join('\n  - ')}`);
    this.name = 'ConfigError';
  }
}

/** Parses durations such as `500ms`, `45s`, `15m`, `24h` or `30d` into milliseconds. */
export function parseDuration(value: string): number | null {
  const match = DURATION_PATTERN.exec(value.trim());
  if (!match?.[1] || !match[2]) return null;
  const unitMs = DURATION_UNITS_MS[match[2]];
  return unitMs === undefined ? null : Number(match[1]) * unitMs;
}

/** Collects problems instead of throwing on the first one, so a bad `.env` is fixed in one pass. */
function createReader(env: Env) {
  const problems: string[] = [];

  const raw = (key: string): string | undefined => {
    const value = env[key]?.trim();
    if (value) return value;
    return (DEFAULTS as Record<string, string | undefined>)[key];
  };

  const required = (key: string): string => {
    const value = raw(key);
    if (!value) problems.push(`${key} is required`);
    return value ?? '';
  };

  const optional = (key: string): string | undefined => raw(key);

  const positiveInt = (key: string): number => {
    const value = Number(required(key));
    if (!Number.isInteger(value) || value <= 0) problems.push(`${key} must be a positive integer`);
    return value;
  };

  const duration = (key: string): number => {
    const value = parseDuration(required(key));
    if (value === null || value <= 0) problems.push(`${key} must be a duration like 15m or 24h`);
    return value ?? 0;
  };

  const boolean = (key: string): boolean => {
    const value = required(key);
    if (value !== 'true' && value !== 'false') problems.push(`${key} must be true or false`);
    return value === 'true';
  };

  const oneOf = <T extends string>(key: string, allowed: readonly T[]): T => {
    const value = required(key);
    if (!allowed.includes(value as T)) problems.push(`${key} must be one of ${allowed.join(', ')}`);
    return value as T;
  };

  return { problems, required, optional, positiveInt, duration, boolean, oneOf };
}

export function loadConfig(env: Env): Config {
  const read = createReader(env);

  const nodeEnv = read.oneOf('NODE_ENV', NODE_ENVS);
  const isTest = nodeEnv === 'test';
  const databaseUrl = read.required(isTest ? 'DATABASE_URL_TEST' : 'DATABASE_URL');
  const jwtAccessSecret = read.required('JWT_ACCESS_SECRET');
  if (jwtAccessSecret && jwtAccessSecret.length < MIN_JWT_SECRET_LENGTH) {
    read.problems.push(`JWT_ACCESS_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters`);
  }

  const config: Config = {
    nodeEnv,
    isTest,
    isProduction: nodeEnv === 'production',
    port: read.positiveInt('PORT'),
    appUrl: read.required('APP_URL'),
    databaseUrl,
    jwtAccessSecret,
    accessTokenTtlSeconds: Math.floor(read.duration('ACCESS_TOKEN_TTL') / MS_PER_SECOND),
    refreshTokenTtlDays: read.positiveInt('REFRESH_TOKEN_TTL_DAYS'),
    uploadDir: resolve(read.required('UPLOAD_DIR')),
    smtp: Object.freeze({
      host: read.required('SMTP_HOST'),
      port: read.positiveInt('SMTP_PORT'),
      user: read.optional('SMTP_USER'),
      pass: read.optional('SMTP_PASS'),
      secure: read.boolean('SMTP_SECURE'),
    }),
    mailFrom: read.required('MAIL_FROM'),
    resetTokenTtlMs: read.duration('RESET_TOKEN_TTL'),
    verifyTokenTtlMs: read.duration('VERIFY_TOKEN_TTL'),
  };

  if (read.problems.length > 0) throw new ConfigError(read.problems);
  return Object.freeze(config);
}

/** `apps/api/.env`, resolved from this file so it works from both `src/` and `dist/`. */
const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));

// Values already in the environment win over the file (Node never overrides them).
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

export const config: Config = loadConfig(process.env);
