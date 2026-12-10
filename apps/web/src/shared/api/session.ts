import type { AuthResponse } from '@odin/shared';

/** The signed-in session, in memory only (spec section 6): the access token and the user. */
export type Session = AuthResponse;

type Listener = (session: Session | null) => void;

let current: Session | null = null;
const listeners = new Set<Listener>();

export function getSession(): Session | null {
  return current;
}

/**
 * Replaces the session and tells every subscriber. The API client calls it on refresh, and
 * `AuthContext` on login, register and logout; later steps call it when the API issues a new
 * session (e.g. a password change).
 */
export function setSession(session: Session | null): void {
  if (session === null && current === null) return;
  current = session;
  listeners.forEach((listener) => {
    listener(session);
  });
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
