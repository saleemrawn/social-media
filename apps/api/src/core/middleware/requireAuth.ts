import type { Request } from 'express';
import { AppError } from '../errors.js';
import { JWT_STRATEGY, authenticate, type AuthUser } from '../passport.js';

export type { AuthUser };

const AUTH_REQUIRED_MESSAGE = 'Authentication required';

/** Verifies the bearer access token with passport-jwt and loads its user (spec section 6). */
export const requireAuth = authenticate(JWT_STRATEGY, AUTH_REQUIRED_MESSAGE);

/** The user `requireAuth` loaded. Fails closed with 401 if a route forgot the middleware. */
export function authUser(req: Request): AuthUser {
  if (!req.user) throw new AppError('UNAUTHORIZED', AUTH_REQUIRED_MESSAGE);
  return req.user;
}
