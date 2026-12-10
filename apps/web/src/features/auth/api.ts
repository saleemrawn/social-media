import type {
  AuthResponse,
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  LoginRequest,
  ReactivateRequest,
  RegisterRequest,
  ResetPasswordRequest,
} from '@odin/shared';
import { api } from '@/shared/api';

/** A 401 from these means bad credentials or no session, never an expired access token. */
const NO_RETRY = { retryOnUnauthorized: false } as const;

export function login(input: LoginRequest): Promise<AuthResponse> {
  return api.post<AuthResponse>('/auth/login', input, NO_RETRY);
}

export function register(input: RegisterRequest): Promise<AuthResponse> {
  return api.post<AuthResponse>('/auth/register', input, NO_RETRY);
}

export function logout(): Promise<void> {
  return api.post<undefined>('/auth/logout', undefined, NO_RETRY);
}

/** Restores a deactivated account with a new password and signs it in (spec 5.8). */
export function reactivate(input: ReactivateRequest): Promise<AuthResponse> {
  return api.post<AuthResponse>('/auth/reactivate', input, NO_RETRY);
}

/** Always answers with the same generic message, match or not (spec 5.9). */
export function forgotPassword(input: ForgotPasswordRequest): Promise<ForgotPasswordResponse> {
  return api.post<ForgotPasswordResponse>('/auth/forgot-password', input, NO_RETRY);
}

/** Sets a new password with an emailed token; the user then logs in (spec 5.9). */
export function resetPassword(input: ResetPasswordRequest): Promise<void> {
  return api.post<undefined>('/auth/reset-password', input, NO_RETRY);
}
