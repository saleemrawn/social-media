import { createContext } from 'react';
import type { CurrentUser, LoginRequest, ReactivateRequest, RegisterRequest } from '@odin/shared';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthContextValue {
  /** `loading` until the boot-time refresh settles. */
  status: AuthStatus;
  user: CurrentUser | null;
  login: (input: LoginRequest) => Promise<void>;
  register: (input: RegisterRequest) => Promise<void>;
  /** Restores a deactivated account and signs it in, like `login`. */
  reactivate: (input: ReactivateRequest) => Promise<void>;
  /** Always signs out locally, even when the request fails. */
  logout: () => Promise<void>;
  /** Refetches the signed-in user (e.g. after verifying an email), keeping the access token. */
  refreshCurrentUser: () => Promise<void>;
}

/** Provided by `AuthProvider`; read it with `useAuth`. */
export const AuthContext = createContext<AuthContextValue | null>(null);
