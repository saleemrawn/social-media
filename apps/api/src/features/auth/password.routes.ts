import { Router } from 'express';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import * as controller from './auth.controller.js';
import { changePasswordValidators } from './auth.validators.js';

/**
 * PATCH /me/password, mounted at `/me/password` ahead of the users feature's `meRouter`. It lives
 * here because it rewrites the caller's session and refresh cookie, which the auth feature owns.
 */
export const passwordRouter = Router();

passwordRouter.use(requireAuth);
passwordRouter.patch('/', changePasswordValidators, validate, controller.changePassword);
