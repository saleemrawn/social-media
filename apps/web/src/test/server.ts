import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ApiErrorBody, AuthResponse, ErrorCode, Paginated, PostDTO } from '@odin/shared';

const EMPTY_FEED: Paginated<PostDTO> = { items: [], nextCursor: null };

/**
 * The fake API every web test talks to. Signed out by default: a refresh answers 401. The
 * home feed is empty unless a test says otherwise, since every signed-in test lands on it.
 */
export const server = setupServer(
  http.post('/api/auth/refresh', () => apiError(401, 'UNAUTHORIZED', 'Not signed in')),
  http.get('/api/feed', () => HttpResponse.json(EMPTY_FEED)),
);

/** An error response in the API's envelope (spec section 7). */
export function apiError(
  status: number,
  code: ErrorCode,
  message: string,
  { details, headers }: { details?: unknown; headers?: Record<string, string> } = {},
) {
  const body: ApiErrorBody = {
    error: { code, message, ...(details === undefined ? {} : { details }) },
  };
  return HttpResponse.json(body, { status, headers });
}

/** Makes `POST /auth/refresh` restore `session`, as it would for a signed-in browser. */
export function mockSignedIn(session: AuthResponse) {
  server.use(http.post('/api/auth/refresh', () => HttpResponse.json(session)));
}
