import { ERROR_CODES, type ErrorCode, type RealtimeErrorData } from '@odin/shared';
import type { ExtendedError } from 'socket.io';
import { verifyAccessToken } from '../accessToken.js';
import { findActiveUser } from '../userLookup.js';
import type { RealtimeSocket } from './server.js';

const UNAUTHORIZED_MESSAGE = 'Authentication required';
const INTERNAL_ERROR_MESSAGE = 'Something went wrong';

/** A handshake refusal: the client's `connect_error` gets `message: code` and `data`. */
function handshakeError(code: ErrorCode, message: string): ExtendedError {
  const data: RealtimeErrorData = { code, message };
  return Object.assign(new Error(code), { data });
}

function tokenFrom(socket: RealtimeSocket): string | null {
  const { token } = socket.handshake.auth as Record<string, unknown>;
  return typeof token === 'string' ? token : null;
}

/**
 * socket.io middleware: the handshake's `auth.token` must be a valid access token for an active
 * user (spec sections 6 and 8). Passport can't run here, so this uses the same token rules and the
 * same user lookup as `requireAuth`. An expired token is refused like any other, and the client
 * then refreshes and reconnects.
 */
export function authenticateSocket(
  socket: RealtimeSocket,
  next: (error?: ExtendedError) => void,
): void {
  const token = tokenFrom(socket);
  const userId = token === null ? null : verifyAccessToken(token);
  findActiveUser(userId).then(
    (user) => {
      if (!user) {
        next(handshakeError(ERROR_CODES.UNAUTHORIZED, UNAUTHORIZED_MESSAGE));
        return;
      }
      socket.data = { userId: user.id };
      next();
    },
    (error: unknown) => {
      console.error('[socket handshake] user lookup failed', error);
      next(handshakeError(ERROR_CODES.INTERNAL_ERROR, INTERNAL_ERROR_MESSAGE));
    },
  );
}
