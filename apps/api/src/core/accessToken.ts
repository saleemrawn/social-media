import jwt from 'jsonwebtoken';
import { config } from './config.js';

export const ACCESS_TOKEN_ALGORITHM = 'HS256';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Signs a short-lived access JWT with payload `{ sub: userId }` (spec section 6). */
export function signAccessToken(userId: string): string {
  return jwt.sign({}, config.jwtAccessSecret, {
    algorithm: ACCESS_TOKEN_ALGORITHM,
    expiresIn: config.accessTokenTtlSeconds,
    subject: userId,
  });
}

/** The user id a verified payload names: its `sub`, when that is a UUID; otherwise null. */
export function userIdFromPayload(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null || !('sub' in payload)) return null;
  const { sub } = payload;
  return typeof sub === 'string' && UUID_PATTERN.test(sub) ? sub : null;
}

/**
 * Returns the user id of a valid, unexpired access token, or null for anything else. HTTP routes
 * check tokens through passport-jwt (`core/passport.ts`); this is for callers outside Express.
 */
export function verifyAccessToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, config.jwtAccessSecret, {
      algorithms: [ACCESS_TOKEN_ALGORITHM],
    });
    return userIdFromPayload(payload);
  } catch {
    // Expired, malformed or forged: all mean "not signed in".
    return null;
  }
}
