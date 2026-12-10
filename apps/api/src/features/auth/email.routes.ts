import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import * as controller from './auth.controller.js';
import { changeEmailValidators } from './auth.validators.js';

/**
 * The signed-in user's email (spec 5.10), mounted at `/me/email` ahead of the users feature's
 * `meRouter`. It lives here because the auth feature owns verification tokens. None of these
 * routes run `requireVerified`: an unverified user must be able to fix a mistyped address. The
 * change and resend rate limiters are added in build step A16.
 */
export const emailRouter = Router();

emailRouter.use(requireAuth);
emailRouter.patch('/', changeEmailValidators, validate, controller.changeEmail);
emailRouter.post('/verification', controller.resendVerification);
emailRouter.delete('/pending', controller.cancelPendingEmail);
