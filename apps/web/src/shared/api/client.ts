import type { AuthResponse } from '@odin/shared';
import { ApiError, NetworkError } from './errors';
import { getSession, setSession } from './session';

const API_BASE = '/api';
const REFRESH_PATH = '/auth/refresh';
/** Web Locks name that serializes refreshes across tabs (see `refreshSession`). */
const REFRESH_LOCK = 'odin:refresh';
const NO_CONTENT = 204;
const UNAUTHORIZED = 401;

export interface RequestOptions {
  signal?: AbortSignal;
  /**
   * On a 401, refresh the session once and retry (spec section 6). The auth endpoints turn
   * this off: their 401 means bad credentials or no session, not an expired access token.
   */
  retryOnUnauthorized?: boolean;
  /**
   * Hold the `odin:refresh` lock for the whole request, for one whose response rotates the
   * refresh cookie (a password change, spec section 8): no refresh, in this tab or another, can
   * then send the cookie it revokes. The token is read once the lock is held.
   */
  holdsRefreshLock?: boolean;
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

let refreshInFlight: Promise<AuthResponse> | null = null;

async function send(
  method: Method,
  path: string,
  body: unknown,
  token: string | null,
  signal?: AbortSignal,
) {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  // fetch sets a FormData body's multipart content type itself, boundary included.
  const isMultipart = body instanceof FormData;
  if (body !== undefined && !isMultipart) headers.set('Content-Type', 'application/json');
  try {
    return await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined || isMultipart ? body : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new NetworkError(error);
  }
}

/** By name: a DOMException from another realm (e.g. Node's fetch under jsdom) fails instanceof. */
function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

async function parse<T>(response: Response): Promise<T> {
  if (!response.ok) throw await ApiError.fromResponse(response);
  if (response.status === NO_CONTENT) return undefined as T;
  return (await response.json()) as T;
}

function request<T>(
  method: Method,
  path: string,
  body: unknown,
  { signal, retryOnUnauthorized = true, holdsRefreshLock = false }: RequestOptions = {},
): Promise<T> {
  const attempt = { method, path, body, signal, retryOnUnauthorized };
  if (!holdsRefreshLock) return sendWithRetry<T>(attempt, refreshSession);
  // Web Locks aren't reentrant: inside the lock a 401 refreshes directly, since
  // `refreshSession` would wait for the lock this request holds.
  return withRefreshLock(() => sendWithRetry<T>(attempt, runRefresh));
}

interface Attempt {
  method: Method;
  path: string;
  body: unknown;
  signal: AbortSignal | undefined;
  retryOnUnauthorized: boolean;
}

/** Sends the request; on a 401 it retries once with a refreshed token (spec section 6). */
async function sendWithRetry<T>(
  { method, path, body, signal, retryOnUnauthorized }: Attempt,
  refresh: () => Promise<AuthResponse>,
): Promise<T> {
  const token = getSession()?.accessToken ?? null;
  const response = await send(method, path, body, token, signal);
  if (response.status !== UNAUTHORIZED || !retryOnUnauthorized) return parse<T>(response);

  const retryToken = await tokenForRetry(token, refresh);
  if (retryToken === null) return parse<T>(response);

  const retried = await send(method, path, body, retryToken, signal);
  if (retried.status === UNAUTHORIZED) setSession(null);
  return parse<T>(retried);
}

/**
 * The token to retry a 401 with: one another request has refreshed meanwhile, else a fresh
 * one. Null when the session can't be refreshed (the user is then signed out).
 */
async function tokenForRetry(
  staleToken: string | null,
  refresh: () => Promise<AuthResponse>,
): Promise<string | null> {
  const current = getSession()?.accessToken ?? null;
  if (current !== null && current !== staleToken) return current;
  try {
    return (await refresh()).accessToken;
  } catch {
    return null;
  }
}

async function runRefresh(): Promise<AuthResponse> {
  const response = await send('POST', REFRESH_PATH, undefined, null);
  if (response.status === UNAUTHORIZED) setSession(null);
  const session = await parse<AuthResponse>(response);
  setSession(session);
  return session;
}

/**
 * Exchanges the refresh cookie for a new session (spec section 6) and stores it. Rotation
 * revokes a token's whole family when it is presented twice, so refreshes must never overlap:
 * concurrent calls share one request, and the Web Locks API serializes tabs, so a waiting tab
 * sends the cookie the first one rotated. A 401 signs the user out; other failures keep the session.
 */
export function refreshSession(): Promise<AuthResponse> {
  refreshInFlight ??= withRefreshLock(runRefresh).finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = (navigator as Partial<Navigator>).locks;
  if (!locks) return task();
  return locks.request(REFRESH_LOCK, task);
}

/** Test-only: forget an in-flight refresh between tests. */
export function resetClientState(): void {
  refreshInFlight = null;
}

/**
 * Typed calls to `/api` (spec section 11): JSON in (or a `FormData` body, sent as multipart) and
 * out, bearer auth, refresh-and-retry.
 */
export const api = Object.freeze({
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('POST', path, body, options),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PATCH', path, body, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PUT', path, body, options),
  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>('DELETE', path, undefined, options),
});
