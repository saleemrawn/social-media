import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const NODE_ENVS = ['development', 'test', 'production'] as const;
type NodeEnv = (typeof NODE_ENVS)[number];
const STORAGE_DRIVERS = ['local', 's3'] as const;
const HTTP_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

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
const RATE_LIMIT_PATTERN = /^(\d+)\s*\/\s*(\S+)$/;

/** Each rate limit scope (spec section 10) and the env var that overrides it as `<n>/<duration>`. */
const RATE_LIMIT_ENV = Object.freeze({
  login: 'RATE_LIMIT_LOGIN',
  reactivate: 'RATE_LIMIT_REACTIVATE',
  register: 'RATE_LIMIT_REGISTER',
  forgotPasswordEmail: 'RATE_LIMIT_FORGOT_PASSWORD_EMAIL',
  forgotPasswordIp: 'RATE_LIMIT_FORGOT_PASSWORD_IP',
  resetPassword: 'RATE_LIMIT_RESET_PASSWORD',
  verifyEmail: 'RATE_LIMIT_VERIFY_EMAIL',
  refresh: 'RATE_LIMIT_REFRESH',
  posts: 'RATE_LIMIT_POSTS',
  likesFollows: 'RATE_LIMIT_LIKES_FOLLOWS',
  avatar: 'RATE_LIMIT_AVATAR',
  emailChange: 'RATE_LIMIT_EMAIL_CHANGE',
  emailResend: 'RATE_LIMIT_EMAIL_RESEND',
  global: 'RATE_LIMIT_GLOBAL',
});

export type RateLimitScope = keyof typeof RATE_LIMIT_ENV;
export type RateLimit = Readonly<{ limit: number; windowMs: number }>;

const DEFAULTS = Object.freeze({
  NODE_ENV: 'development',
  PORT: '3000',
  APP_URL: 'http://localhost:5173',
  ACCESS_TOKEN_TTL: '15m',
  REFRESH_TOKEN_TTL_DAYS: '30',
  UPLOAD_DIR: './uploads',
  STORAGE_DRIVER: 'local',
  S3_REGION: 'auto',
  S3_FORCE_PATH_STYLE: 'false',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  SMTP_SECURE: 'false',
  MAIL_FROM: 'Odin <no-reply@odin.local>',
  RESET_TOKEN_TTL: '30m',
  VERIFY_TOKEN_TTL: '24h',
  TRUST_PROXY: '0',
  RATE_LIMIT_LOGIN: '5/15m',
  RATE_LIMIT_REACTIVATE: '5/15m',
  RATE_LIMIT_REGISTER: '5/1h',
  RATE_LIMIT_FORGOT_PASSWORD_EMAIL: '3/1h',
  RATE_LIMIT_FORGOT_PASSWORD_IP: '10/1h',
  RATE_LIMIT_RESET_PASSWORD: '10/15m',
  RATE_LIMIT_VERIFY_EMAIL: '10/15m',
  RATE_LIMIT_REFRESH: '60/15m',
  RATE_LIMIT_POSTS: '30/15m',
  RATE_LIMIT_LIKES_FOLLOWS: '120/15m',
  RATE_LIMIT_AVATAR: '10/1h',
  RATE_LIMIT_EMAIL_CHANGE: '5/1h',
  RATE_LIMIT_EMAIL_RESEND: '3/1h',
  RATE_LIMIT_GLOBAL: '300/15m',
});

/** Where uploaded images are stored (spec section 9). */
export type StorageConfig =
  | Readonly<{ driver: 'local' }>
  | Readonly<{
      driver: 's3';
      endpoint: string;
      region: string;
      bucket: string;
      accessKeyId: string;
      secretAccessKey: string;
      forcePathStyle: boolean;
      /** The bucket's public base URL, without a trailing slash. */
      publicUrl: string;
    }>;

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
  readonly storage: StorageConfig;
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
  /** Proxy hops to trust for the client IP (Express `trust proxy`); 0 trusts none. */
  readonly trustProxy: number;
  readonly rateLimits: Readonly<Record<RateLimitScope, RateLimit>>;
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

/** Parses a rate limit such as `5/15m` (5 requests per 15 minutes); both parts must be positive. */
export function parseRateLimit(value: string): RateLimit | null {
  const match = RATE_LIMIT_PATTERN.exec(value.trim());
  if (!match?.[1] || !match[2]) return null;
  const limit = Number(match[1]);
  const windowMs = parseDuration(match[2]);
  if (limit <= 0 || windowMs === null || windowMs <= 0) return null;
  return Object.freeze({ limit, windowMs });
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

  const nonNegativeInt = (key: string): number => {
    const value = Number(required(key));
    if (!Number.isInteger(value) || value < 0)
      problems.push(`${key} must be 0 or a positive integer`);
    return value;
  };

  const rateLimit = (key: string): RateLimit => {
    const value = parseRateLimit(required(key));
    if (value === null) problems.push(`${key} must be a rate limit like 5/15m`);
    return value ?? Object.freeze({ limit: 0, windowMs: 0 });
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

  const httpUrl = (key: string): string => {
    const value = required(key);
    if (!value) return value;
    if (!URL.canParse(value) || !HTTP_PROTOCOLS.has(new URL(value).protocol)) {
      problems.push(`${key} must be an http(s) URL`);
    }
    return value.replace(/\/+$/, '');
  };

  return {
    problems,
    required,
    httpUrl,
    optional,
    positiveInt,
    nonNegativeInt,
    duration,
    rateLimit,
    boolean,
    oneOf,
  };
}

/** The S3 settings are read, and required, only for the `s3` driver. */
function readStorage(read: ReturnType<typeof createReader>): StorageConfig {
  const driver = read.oneOf('STORAGE_DRIVER', STORAGE_DRIVERS);
  if (driver !== 's3') return Object.freeze({ driver: 'local' });
  return Object.freeze({
    driver,
    endpoint: read.httpUrl('S3_ENDPOINT'),
    region: read.required('S3_REGION'),
    bucket: read.required('S3_BUCKET'),
    accessKeyId: read.required('S3_ACCESS_KEY_ID'),
    secretAccessKey: read.required('S3_SECRET_ACCESS_KEY'),
    forcePathStyle: read.boolean('S3_FORCE_PATH_STYLE'),
    publicUrl: read.httpUrl('STORAGE_PUBLIC_URL'),
  });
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
    storage: readStorage(read),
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
    trustProxy: read.nonNegativeInt('TRUST_PROXY'),
    rateLimits: Object.freeze(
      Object.fromEntries(
        Object.entries(RATE_LIMIT_ENV).map(([scope, key]) => [scope, read.rateLimit(key)]),
      ) as Record<RateLimitScope, RateLimit>,
    ),
  };

  if (read.problems.length > 0) throw new ConfigError(read.problems);
  return Object.freeze(config);
}

/** `apps/api/.env`, resolved from this file so it works from both `src/` and `dist/`. */
const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));

// Values already in the environment win over the file (Node never overrides them).
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

export const config: Config = loadConfig(process.env);
