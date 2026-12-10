import type { RequestHandler } from 'express';
import { AppError } from '../errors.js';
import { authUser } from './requireAuth.js';

const NOT_VERIFIED_MESSAGE = 'Verify your email to do that';

/**
 * The soft verification gate (spec 5.10): runs after `requireAuth` on posting, editing, liking and
 * following, and refuses an unverified user with 403 EMAIL_NOT_VERIFIED. Fails closed with 401
 * through `authUser` if a route forgot `requireAuth`.
 */
export const requireVerified: RequestHandler = (req, _res, next) => {
  if (authUser(req).emailVerifiedAt === null) {
    throw new AppError('EMAIL_NOT_VERIFIED', NOT_VERIFIED_MESSAGE);
  }
  next();
};
