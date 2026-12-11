import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@odin/shared';

/** A socket typed with the events of spec section 8. */
export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Opens the realtime connection (spec section 8) with the access token in the handshake. It
 * is same-origin (Vite proxies `/socket.io` in dev) and WebSocket only, so no polling requests.
 * `forceNew` gives every token its own connection rather than socket.io's shared one. This is
 * the only module that imports socket.io-client, so web tests swap it for `test/fakeSocket.ts`.
 */
export function connectSocket(token: string): AppSocket {
  return io({ auth: { token }, transports: ['websocket'], forceNew: true });
}
