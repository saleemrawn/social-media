import cookieParser from 'cookie-parser';
import { Router } from 'express';
import {
  forgotPasswordEmailLimiter,
  forgotPasswordIpLimiter,
  loginLimiter,
  reactivateLimiter,
  refreshLimiter,
  registerLimiter,
  resetPasswordLimiter,
  verifyEmailLimiter,
} from '../../core/middleware/rateLimit.js';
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

// Each route but logout has its rate limiter (spec section 10) ahead of its validators.
export const authRouter = Router();

registerLocalStrategy();

authRouter.use(cookieParser());
authRouter.post('/register', registerLimiter, registerValidators, validate, controller.register);
// Validators run first, so passport-local never sees missing fields or falls back to req.query.
authRouter.post(
  '/login',
  loginLimiter,
  loginValidators,
  validate,
  authenticate(LOCAL_STRATEGY, INVALID_CREDENTIALS_MESSAGE),
  controller.login,
);
authRouter.post(
  '/reactivate',
  reactivateLimiter,
  reactivateValidators,
  validate,
  controller.reactivate,
);
authRouter.post(
  '/forgot-password',
  forgotPasswordIpLimiter,
  forgotPasswordEmailLimiter,
  forgotPasswordValidators,
  validate,
  controller.forgotPassword,
);
authRouter.post(
  '/reset-password',
  resetPasswordLimiter,
  resetPasswordValidators,
  validate,
  controller.resetPassword,
);
authRouter.post(
  '/verify-email',
  verifyEmailLimiter,
  verifyEmailValidators,
  validate,
  controller.verifyEmail,
);
authRouter.post('/refresh', refreshLimiter, controller.refresh);
authRouter.post('/logout', controller.logout);
