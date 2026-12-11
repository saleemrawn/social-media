import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { ERROR_CODES } from '@odin/shared';
import type { RealtimeErrorData } from '@odin/shared';
import { getSession, refreshSession, subscribe } from '@/shared/api';
import { PostSubscriptionContext } from './PostSubscriptionContext';
import { PostSubscriptions } from './postSubscriptions';
import { connectSocket } from './socket';
import type { AppSocket } from './socket';
import { SocketContext } from './SocketContext';
import type { SocketConnection } from './SocketContext';

/** How long to wait before connecting again after the server refused for a reason other than the token. */
export const SOCKET_RETRY_DELAY_MS = 5_000;

/** The `disconnect` reason when the server closed the socket (e.g. `disconnectUser`). */
const SERVER_DISCONNECT = 'io server disconnect';

function currentToken(): string | null {
  return getSession()?.accessToken ?? null;
}

/** The error code of a refused handshake (`core/realtime/auth.ts` on the API). */
function refusalCode(error: Error): string | undefined {
  return (error as Error & { data?: Partial<RealtimeErrorData> }).data?.code;
}

/**
 * The realtime connection (spec section 8): one socket per access token, so a refreshed
 * token reconnects and signing out closes it.
 *
 * - A transient failure is left to socket.io, which reconnects by itself.
 * - A handshake refused as `UNAUTHORIZED` refreshes the session, and the new token connects.
 *   If the token that refresh gave is refused as well, it stops until the token changes again.
 * - Any other refusal is retried after `SOCKET_RETRY_DELAY_MS`.
 * - A socket the server closes (a sign-out everywhere) refreshes the session too: a 401 signs
 *   this tab out, success reconnects with the new token, and any other failure reconnects with
 *   the current one.
 *
 * It also holds the post subscriptions (`usePostSubscription`), which outlive any one socket
 * and are sent again on every connect.
 */
export function SocketProvider({ children }: { children: ReactNode }) {
  const token = useSyncExternalStore(subscribe, currentToken);
  const [connection, setConnection] = useState<SocketConnection | null>(null);
  /** The token a refresh started by the socket gave, so a refusal of it isn't retried. */
  const refreshedToken = useRef<string | null>(null);
  const [postSubscriptions] = useState(() => new PostSubscriptions());

  useEffect(() => {
    if (token === null) return;
    const socket: AppSocket = connectSocket(token);
    let connections = 0;
    let isClosed = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    function reconnectWithSameToken(): void {
      if (!isClosed && currentToken() === token) socket.connect();
    }

    socket.on('connect', () => {
      connections += 1;
      setConnection({ socket, connection: connections });
      postSubscriptions.attach(socket);
    });

    socket.on('connect_error', (error) => {
      if (socket.active) return;
      if (refusalCode(error) !== ERROR_CODES.UNAUTHORIZED) {
        retryTimer = setTimeout(reconnectWithSameToken, SOCKET_RETRY_DELAY_MS);
        return;
      }
      if (refreshedToken.current === token) return;
      // Success sets a new token, which reconnects; a 401 has already signed the user out.
      refreshSession().then(
        (session) => {
          refreshedToken.current = session.accessToken;
        },
        () => {},
      );
    });

    socket.on('disconnect', (reason) => {
      postSubscriptions.detach(socket);
      if (reason !== SERVER_DISCONNECT) return;
      refreshSession().then(() => {}, reconnectWithSameToken);
    });

    return () => {
      isClosed = true;
      clearTimeout(retryTimer);
      postSubscriptions.detach(socket);
      socket.disconnect();
      setConnection((current) => (current?.socket === socket ? null : current));
    };
  }, [token, postSubscriptions]);

  return (
    <PostSubscriptionContext value={postSubscriptions}>
      <SocketContext value={connection}>{children}</SocketContext>
    </PostSubscriptionContext>
  );
}
