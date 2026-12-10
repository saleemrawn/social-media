import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ApiErrorBody, AuthResponse, ErrorCode } from '@odin/shared';

/** The fake API every web test talks to. Signed out by default: a refresh answers 401. */
export const server = setupServer(
  http.post('/api/auth/refresh', () => apiError(401, 'UNAUTHORIZED', 'Not signed in')),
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
