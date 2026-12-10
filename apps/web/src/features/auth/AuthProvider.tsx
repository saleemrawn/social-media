import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { LoginRequest, ReactivateRequest, RegisterRequest } from '@odin/shared';
import { ApiError, getSession, refreshSession, setSession, subscribe } from '@/shared/api';
import { notify } from '@/shared/ui';
import * as authApi from './api';
import { AuthContext } from './AuthContext';
import type { AuthContextValue, AuthStatus } from './AuthContext';

async function login(input: LoginRequest): Promise<void> {
  setSession(await authApi.login(input));
}

async function register(input: RegisterRequest): Promise<void> {
  setSession(await authApi.register(input));
}

async function reactivate(input: ReactivateRequest): Promise<void> {
  setSession(await authApi.reactivate(input));
}

async function logout(): Promise<void> {
  try {
    await authApi.logout();
  } catch (error) {
    // The refresh cookie may survive a failed request, so say so rather than fail silently.
    notify.fromApiError(error);
  } finally {
    setSession(null);
  }
}

async function refreshCurrentUser(): Promise<void> {
  const user = await authApi.fetchCurrentUser();
  const session = getSession();
  // A sign-out while the request was in flight wins: never revive a cleared session.
  if (session) setSession({ ...session, user });
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/**
 * The session for the React tree (spec section 11). It mirrors the `shared/api` session
 * store, so whatever changes the session (a refresh, a failed refresh, login, logout) shows
 * up here. On boot it restores the session from the refresh cookie (spec section 6).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const session = useSyncExternalStore(subscribe, getSession);
  const [isBootstrapping, setIsBootstrapping] = useState(() => getSession() === null);

  useEffect(() => {
    if (!isBootstrapping) return;
    // refreshSession is single-flight, so StrictMode's second run shares the first request.
    refreshSession()
      .catch((error: unknown) => {
        if (!isUnauthorized(error)) notify.fromApiError(error);
      })
      .finally(() => {
        setIsBootstrapping(false);
      });
  }, [isBootstrapping]);

  const status: AuthStatus = session ? 'authenticated' : isBootstrapping ? 'loading' : 'anonymous';
  const value: AuthContextValue = {
    status,
    user: session?.user ?? null,
    login,
    register,
    reactivate,
    logout,
    refreshCurrentUser,
  };

  return <AuthContext value={value}>{children}</AuthContext>;
}
