import type {
  AuthResponse,
  ChangeEmailRequest,
  ChangePasswordRequest,
  EmailStatus,
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  ReactivateRequest,
  RegisterRequest,
  ResetPasswordRequest,
  VerifyEmailRequest,
} from '@odin/shared';
import type { CookieOptions, Request, Response } from 'express';
import { matchedData } from 'express-validator';
import { config } from '../../core/config.js';
import { AppError } from '../../core/errors.js';
import { authUser } from '../../core/middleware/requireAuth.js';
import * as authService from './auth.service.js';
import * as emailChange from './emailChange.js';
import * as emailVerification from './emailVerification.js';
import * as passwordReset from './passwordReset.js';

const REFRESH_COOKIE = 'refresh_token';
/** The cookie only travels to the auth endpoints (spec section 6). */
const REFRESH_COOKIE_PATH = '/api/auth';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function refreshCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
  };
}

function readRefreshCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
}

function sendSession(res: Response, status: number, session: authService.AuthSession): void {
  res.cookie(REFRESH_COOKIE, session.refreshToken, {
    ...refreshCookieOptions(),
    maxAge: config.refreshTokenTtlDays * MS_PER_DAY,
  });
  const body: AuthResponse = { accessToken: session.accessToken, user: session.user };
  res.status(status).json(body);
}

export async function register(req: Request, res: Response): Promise<void> {
  const session = await authService.register(matchedData<RegisterRequest>(req));
  sendSession(res, 201, session);
}

export async function login(req: Request, res: Response): Promise<void> {
  // passport-local has already checked the credentials and set req.user.
  sendSession(res, 200, await authService.startSession(authUser(req)));
}

export async function reactivate(req: Request, res: Response): Promise<void> {
  sendSession(res, 200, await authService.reactivate(matchedData<ReactivateRequest>(req)));
}

export async function refresh(req: Request, res: Response): Promise<void> {
  try {
    sendSession(res, 200, await authService.refresh(readRefreshCookie(req)));
  } catch (error) {
    // A dead session clears the cookie; other failures (e.g. the DB is down) keep it.
    if (error instanceof AppError && error.code === 'UNAUTHORIZED') clearRefreshCookie(res);
    throw error;
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  await authService.logout(readRefreshCookie(req));
  clearRefreshCookie(res);
  res.sendStatus(204);
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const input = matchedData<ChangePasswordRequest>(req);
  sendSession(res, 200, await authService.changePassword(authUser(req), input));
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  await passwordReset.requestPasswordReset(matchedData<ForgotPasswordRequest>(req));
  const body: ForgotPasswordResponse = { message: passwordReset.FORGOT_PASSWORD_MESSAGE };
  res.status(200).json(body);
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  await passwordReset.resetPassword(matchedData<ResetPasswordRequest>(req));
  res.sendStatus(204);
}

export async function verifyEmail(req: Request, res: Response): Promise<void> {
  await emailVerification.verifyEmail(matchedData<VerifyEmailRequest>(req));
  res.sendStatus(204);
}

export async function resendVerification(req: Request, res: Response): Promise<void> {
  await emailVerification.resendVerification(authUser(req));
  res.sendStatus(204);
}

export async function changeEmail(req: Request, res: Response): Promise<void> {
  const input = matchedData<ChangeEmailRequest>(req);
  const body: EmailStatus = await emailChange.changeEmail(authUser(req), input);
  res.status(200).json(body);
}

export async function cancelPendingEmail(req: Request, res: Response): Promise<void> {
  await emailChange.cancelPendingEmail(authUser(req).id);
  res.sendStatus(204);
}
