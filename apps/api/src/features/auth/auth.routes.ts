import cookieParser from 'cookie-parser';
import { Router } from 'express';
import { validate } from '../../core/middleware/validate.js';
import { authenticate } from '../../core/passport.js';
import * as controller from './auth.controller.js';
import { INVALID_CREDENTIALS_MESSAGE } from './auth.service.js';
import {
  forgotPasswordValidators,
  loginValidators,
  reactivateValidators,
  registerValidators,
  resetPasswordValidators,
  verifyEmailValidators,
} from './auth.validators.js';
import { LOCAL_STRATEGY, registerLocalStrategy } from './localStrategy.js';

// Rate limiters are added in build step A16 (spec section 10).
export const authRouter = Router();

registerLocalStrategy();

authRouter.use(cookieParser());
authRouter.post('/register', registerValidators, validate, controller.register);
// Validators run first, so passport-local never sees missing fields or falls back to req.query.
authRouter.post(
  '/login',
  loginValidators,
  validate,
  authenticate(LOCAL_STRATEGY, INVALID_CREDENTIALS_MESSAGE),
  controller.login,
);
authRouter.post('/reactivate', reactivateValidators, validate, controller.reactivate);
authRouter.post('/forgot-password', forgotPasswordValidators, validate, controller.forgotPassword);
authRouter.post('/reset-password', resetPasswordValidators, validate, controller.resetPassword);
authRouter.post('/verify-email', verifyEmailValidators, validate, controller.verifyEmail);
authRouter.post('/refresh', controller.refresh);
authRouter.post('/logout', controller.logout);
