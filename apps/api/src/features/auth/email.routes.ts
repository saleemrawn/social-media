import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import * as controller from './auth.controller.js';

/**
 * The signed-in user's email (spec 5.10), mounted at `/me/email` ahead of the users feature's
 * `meRouter`. It lives here because the auth feature owns verification tokens. The email change
 * routes join it in build step A15b, and the resend rate limiter in A16.
 */
export const emailRouter = Router();

emailRouter.use(requireAuth);
emailRouter.post('/verification', controller.resendVerification);
