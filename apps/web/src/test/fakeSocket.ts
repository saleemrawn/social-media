import { act } from '@testing-library/react';
import type {
  ClientToServerEvents,
  ErrorCode,
  PostSubscriptionAck,
  PostSubscriptionRequest,
  RealtimeErrorData,
  ServerToClientEvents,
} from '@odin/shared';
import type { AppSocket } from '@/shared/realtime/socket';

type Listener = (...args: never[]) => void;

/** One event the app sent to the server, with its acknowledgement callback. */
export interface EmittedEvent {
  event: keyof ClientToServerEvents;
  payload: PostSubscriptionRequest;
  ack: (result: PostSubscriptionAck) => void;
}

/**
 * Stands in for a socket.io client socket in web tests (`setup.ts` mocks `connectSocket` with
 * `createFakeSocket`). It never talks to a server: a test plays the server with the helpers
 * below. Like a real socket it starts out connecting (`active`), not connected.
 */
export class FakeSocket {
  readonly auth: { token: string };
  connected = false;
  active = true;
  /** Set once the app called `disconnect()`. */
  isClosedByClient = false;
  /** How many times the app called `connect()` itself. */
  connectCalls = 0;
  /** What the app sent with `emit`, oldest first. */
  emitted: readonly EmittedEvent[] = [];
  private listeners = new Map<string, readonly Listener[]>();

  constructor(token: string) {
    this.auth = { token };
  }

  on(event: string, listener: Listener): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }

  off(event: string, listener: Listener): this {
    const remaining = (this.listeners.get(event) ?? []).filter((each) => each !== listener);
    this.listeners.set(event, remaining);
    return this;
  }

  emit(
    event: EmittedEvent['event'],
    payload: EmittedEvent['payload'],
    ack: EmittedEvent['ack'],
  ): this {
    this.emitted = [...this.emitted, { event, payload, ack }];
    return this;
  }

  connect(): this {
    this.connectCalls += 1;
    this.active = true;
    return this;
  }

  disconnect(): this {
    const wasConnected = this.connected;
    this.isClosedByClient = true;
    this.active = false;
    this.connected = false;
    if (wasConnected) this.fire('disconnect', 'io client disconnect');
    return this;
  }

  listenerCount(event: string): number {
    return this.listeners.get(event)?.length ?? 0;
  }

  /** Calls the listeners for `event`, as socket.io would on an incoming packet. */
  fire(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) {
      (listener as (...values: unknown[]) => void)(...args);
    }
  }
}

let created: readonly FakeSocket[] = [];

/** The mock for `connectSocket`. */
export function createFakeSocket(token: string): AppSocket {
  const socket = new FakeSocket(token);
  created = [...created, socket];
  return socket as unknown as AppSocket;
}

/** Every socket the app opened in this test, oldest first. */
export function sockets(): readonly FakeSocket[] {
  return created;
}

export function latestSocket(): FakeSocket {
  const socket = created.at(-1);
  if (!socket) throw new Error('The app has not opened a socket');
  return socket;
}

/** The server accepts the handshake (or a reconnect): `connect` fires. */
export function serverConnect(socket = latestSocket()): void {
  act(() => {
    socket.active = true;
    socket.connected = true;
    socket.fire('connect');
  });
}

/** The server sends `event` to the socket. */
export function serverPush<E extends keyof ServerToClientEvents>(
  event: E,
  payload: Parameters<ServerToClientEvents[E]>[0],
  socket = latestSocket(),
): void {
  act(() => {
    socket.fire(event, payload);
  });
}

/** The server refuses the handshake with `code`, as `core/realtime/auth.ts` does. */
export function serverRefuse(code: ErrorCode, socket = latestSocket()): void {
  const data: RealtimeErrorData = { code, message: 'Refused' };
  act(() => {
    socket.active = false;
    socket.connected = false;
    socket.fire('connect_error', Object.assign(new Error(code), { data }));
  });
}

/** The connection drops in a way socket.io retries by itself (e.g. the network went away). */
export function connectionLost(socket = latestSocket()): void {
  act(() => {
    socket.connected = false;
    socket.fire('disconnect', 'transport close');
  });
}

/** The server closes the socket (`disconnectUser`): socket.io won't reconnect by itself. */
export function serverDisconnect(socket = latestSocket()): void {
  act(() => {
    socket.active = false;
    socket.connected = false;
    socket.fire('disconnect', 'io server disconnect');
  });
}

/** The events named `event` the app sent on `socket`, oldest first. */
export function emitsOf(
  event: EmittedEvent['event'],
  socket = latestSocket(),
): readonly EmittedEvent[] {
  return socket.emitted.filter((emitted) => emitted.event === event);
}

/**
 * The posts the app has subscribed on `socket`, oldest first, as the server would count
 * them if it took every request: subscribed ids minus the ones unsubscribed later.
 */
export function subscribedPostIds(socket = latestSocket()): readonly string[] {
  return socket.emitted.reduce<readonly string[]>((ids, { event, payload }) => {
    const rest = ids.filter((id) => !payload.postIds.includes(id));
    return event === 'post:subscribe' ? [...rest, ...payload.postIds] : rest;
  }, []);
}

/** The server answers the latest `event` the app sent with `result`. */
export function ackLast(
  event: EmittedEvent['event'],
  result: PostSubscriptionAck,
  socket = latestSocket(),
): void {
  const last = emitsOf(event, socket).at(-1);
  if (!last) throw new Error(`The app has not sent ${event}`);
  act(() => {
    last.ack(result);
  });
}

export function resetSockets(): void {
  created = [];
}
