import {
  REALTIME_EVENTS,
  type ClientToServerEvents,
  type PostSubscriptionAck,
  type ServerToClientEvents,
} from '@odin/shared';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connectClient, type Socket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { attachRealtime, closeRealtime } from '../src/core/realtime/index.js';
import { accessTokenFor } from './auth.js';

export type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type EventName = keyof ServerToClientEvents;
type EventPayload<E extends EventName> = Parameters<ServerToClientEvents[E]>[0];

/** How long a test waits for an event before failing, well under Vitest's 5 s test timeout. */
const EVENT_TIMEOUT_MS = 2000;

export interface TestServer {
  /** The listening HTTP server: pass it to supertest so REST calls share the socket.io server. */
  server: HttpServer;
  url: string;
  close: () => Promise<void>;
}

/** The API with realtime attached, listening on a free port, like `server.ts` runs it. */
export async function startTestServer(): Promise<TestServer> {
  const server = createServer(createApp());
  attachRealtime(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${port}`, close: closeRealtime };
}

const openClients = new Set<ClientSocket>();

/** A client socket that does not connect yet, with `auth` as the handshake payload. */
export function clientSocket(url: string, auth: Record<string, unknown>): ClientSocket {
  const socket: ClientSocket = connectClient(url, {
    auth,
    autoConnect: false,
    forceNew: true,
    reconnection: false,
    transports: ['websocket'],
  });
  openClients.add(socket);
  return socket;
}

/** Connects `socket`; resolves once connected, rejects with the `connect_error`. */
export function connect(socket: ClientSocket): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
    socket.connect();
  });
}

/** A socket signed in as `user`, connected. */
export function connectAs(url: string, user: { id: string }): Promise<ClientSocket> {
  return connect(clientSocket(url, { token: accessTokenFor(user.id) }));
}

/** Disconnects every socket the tests opened; call it in `afterEach`. */
export function disconnectClients(): void {
  for (const socket of openClients) socket.disconnect();
  openClients.clear();
}

/** Sends `post:subscribe` and resolves with the server's acknowledgement. */
export function subscribe(socket: ClientSocket, postIds: string[]): Promise<PostSubscriptionAck> {
  return socket.timeout(EVENT_TIMEOUT_MS).emitWithAck(REALTIME_EVENTS.POST_SUBSCRIBE, { postIds });
}

/** Sends `post:unsubscribe` and resolves with the server's acknowledgement. */
export function unsubscribe(socket: ClientSocket, postIds: string[]): Promise<PostSubscriptionAck> {
  return socket
    .timeout(EVENT_TIMEOUT_MS)
    .emitWithAck(REALTIME_EVENTS.POST_UNSUBSCRIBE, { postIds });
}

/** Resolves with the payload of the next `event` on `socket`, or rejects after a timeout. */
export function nextEvent<E extends EventName>(
  socket: ClientSocket,
  event: E,
): Promise<EventPayload<E>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event);
      reject(new Error(`Timed out waiting for "${event}"`));
    }, EVENT_TIMEOUT_MS);
    // socket.io-client's typed `once` can't follow a generic event name, hence the casts.
    const listener = (payload: EventPayload<E>) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, listener as never);
  });
}

/** Every payload of `event` that `socket` receives from now on, in order. */
export function collectEvents<E extends EventName>(
  socket: ClientSocket,
  event: E,
): EventPayload<E>[] {
  const received: EventPayload<E>[] = [];
  const listener = (payload: EventPayload<E>) => {
    received.push(payload);
  };
  socket.on(event, listener as never);
  return received;
}

/** Resolves with the reason once `socket` is disconnected, or rejects after a timeout. */
export function disconnection(socket: ClientSocket): Promise<Socket.DisconnectReason> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for "disconnect"'));
    }, EVENT_TIMEOUT_MS);
    socket.once('disconnect', (reason) => {
      clearTimeout(timer);
      resolve(reason);
    });
  });
}
