import type { AuthResponse, LoginRequest, RegisterRequest } from '@odin/shared';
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
