import type { ClientToServerEvents, ServerToClientEvents } from '@odin/shared';
import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { authenticateSocket } from './auth.js';
import { userRoom } from './rooms.js';
import { registerPostSubscriptions } from './subscriptions.js';

/** What the handshake stores on each socket. */
export interface SocketData {
  userId: string;
}

type ServerSideEvents = Record<string, never>;

/**
 * The largest message a client may send; a bigger one closes its connection. The biggest real
 * payload, a `post:subscribe` of `POST_SUBSCRIPTIONS_MAX` ids, is about 4 KB. Matches the API's
 * JSON body limit (socket.io's default is 1 MB).
 */
const MAX_SOCKET_MESSAGE_BYTES = 16 * 1024;

export type RealtimeServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  ServerSideEvents,
  SocketData
>;
export type RealtimeSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  ServerSideEvents,
  SocketData
>;

/** One process, one socket.io server (spec section 8: no Redis adapter in v1). */
let realtime: RealtimeServer | null = null;

/** The attached server, or null when there is none (as in the REST-only tests). */
export function getRealtime(): RealtimeServer | null {
  return realtime;
}

/**
 * Attaches socket.io to the HTTP server that also serves Express (spec section 8). Every
 * connection is authenticated in the handshake, joins its user's room and can subscribe to posts.
 */
export function attachRealtime(httpServer: HttpServer): RealtimeServer {
  const io: RealtimeServer = new Server(httpServer, {
    serveClient: false,
    maxHttpBufferSize: MAX_SOCKET_MESSAGE_BYTES,
  });
  io.use(authenticateSocket);
  io.on('connection', (socket) => {
    void socket.join(userRoom(socket.data.userId));
    registerPostSubscriptions(socket);
  });
  realtime = io;
  return io;
}

/** Disconnects every socket and closes socket.io and its HTTP server. Safe to call twice. */
export async function closeRealtime(): Promise<void> {
  const io = realtime;
  realtime = null;
  await io?.close();
}
