import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, MemoryStore, rateLimit } from 'express-rate-limit';
import { verifyAccessToken } from '../accessToken.js';
import { config, type RateLimitScope } from '../config.js';
import { AppError } from '../errors.js';

const RATE_LIMITED_MESSAGE = 'Too many requests, try again later';
const BEARER_PREFIX = 'Bearer ';

type KeyGenerator = (req: Request) => string;

/** Every limiter's store, so tests can start each case from zero (`resetRateLimits`). */
const stores: MemoryStore[] = [];

/** The client IP, with IPv4-mapped IPv6 turned into IPv4 and IPv6 grouped by /56 subnet. */
export function ipKey(req: Request): string {
  return ipKeyGenerator(req.ip ?? '');
}

/** A string body field, trimmed and lowercased; anything else is empty. Runs before validators. */
function bodyField(req: Request, field: string): string {
  const body: unknown = req.body;
  if (typeof body !== 'object' || body === null) return '';
  const value: unknown = (body as Record<string, unknown>)[field];
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/** The IP plus one body field (e.g. the login identifier), so one guess target can't be hammered. */
export function ipAndBodyKey(field: string): KeyGenerator {
  return (req) => `${ipKey(req)}|${bodyField(req, field)}`;
}

/** The signed-in user. These limiters run after `requireAuth`; the IP is only a safety net. */
export function userKey(req: Request): string {
  return req.user ? `user:${req.user.id}` : `ip:${ipKey(req)}`;
}

/**
 * The user of a valid Bearer access token, otherwise the IP. The global limiter runs before any
 * route's `requireAuth`, so it checks the token itself (signature and expiry only, no DB lookup).
 */
export function userOrIpKey(req: Request): string {
  const header = req.headers.authorization;
  const userId = header?.startsWith(BEARER_PREFIX)
    ? verifyAccessToken(header.slice(BEARER_PREFIX.length))
    : null;
  return userId ? `user:${userId}` : `ip:${ipKey(req)}`;
}

/**
 * A limiter for one scope of spec section 10, with its limit from config. Over the limit, it sets
 * `Retry-After` and the `RateLimit` headers, and `errorHandler` sends `429 RATE_LIMITED`.
 */
export function createRateLimiter(scope: RateLimitScope, key: KeyGenerator): RequestHandler {
  const { limit, windowMs } = config.rateLimits[scope];
  const store = new MemoryStore();
  stores.push(store);
  return rateLimit({
    limit,
    windowMs,
    store,
    identifier: scope,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: key,
    handler: (_req, _res, next) => {
      next(new AppError('RATE_LIMITED', RATE_LIMITED_MESSAGE));
    },
  });
}

/** Empties every limiter's counts. Tests call it before each case, as they truncate the DB. */
export async function resetRateLimits(): Promise<void> {
  await Promise.all(stores.map((store) => store.resetAll()));
}

// The limiters of spec section 10. A route puts its limiter after `requireAuth`/`requireVerified`
// and before its validators.

export const loginLimiter = createRateLimiter('login', ipAndBodyKey('identifier'));
export const reactivateLimiter = createRateLimiter('reactivate', ipAndBodyKey('email'));
export const registerLimiter = createRateLimiter('register', ipKey);
// Forgot-password runs both: a wide budget per IP across emails, and a tight one per IP and email.
export const forgotPasswordIpLimiter = createRateLimiter('forgotPasswordIp', ipKey);
export const forgotPasswordEmailLimiter = createRateLimiter(
  'forgotPasswordEmail',
  ipAndBodyKey('email'),
);
export const resetPasswordLimiter = createRateLimiter('resetPassword', ipKey);
export const verifyEmailLimiter = createRateLimiter('verifyEmail', ipKey);
export const refreshLimiter = createRateLimiter('refresh', ipKey);
export const postsLimiter = createRateLimiter('posts', userKey);
/** One budget shared by like, unlike, follow and unfollow. */
export const likesFollowsLimiter = createRateLimiter('likesFollows', userKey);
export const avatarLimiter = createRateLimiter('avatar', userKey);
export const emailChangeLimiter = createRateLimiter('emailChange', userKey);
export const emailResendLimiter = createRateLimiter('emailResend', userKey);
/** Every `/api` request but `/health`, on top of any limiter of its own. */
export const globalLimiter = createRateLimiter('global', userOrIpKey);
