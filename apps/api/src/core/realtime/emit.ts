import type { ServerToClientEvents } from '@odin/shared';
import { postRoom, userRoom } from './rooms.js';
import { getRealtime, type RealtimeServer, type RealtimeSocket } from './server.js';

type EventName = keyof ServerToClientEvents;
type EventPayload<E extends EventName> = Parameters<ServerToClientEvents[E]>[0];

/** Sends `event` to every socket of `userId`. A no-op when realtime isn't attached. */
export function emitToUser<E extends EventName>(
  userId: string,
  event: E,
  ...payload: Parameters<ServerToClientEvents[E]>
): void {
  getRealtime()
    ?.to(userRoom(userId))
    .emit(event, ...payload);
}

/**
 * Sends `event` to every socket subscribed to `postId`, the same payload for all of them and with
 * no visibility check, so it must give nothing away; otherwise use `emitToPostSubscribers`. A
 * no-op when realtime isn't attached.
 */
export function emitToPost<E extends EventName>(
  postId: string,
  event: E,
  ...payload: Parameters<ServerToClientEvents[E]>
): void {
  getRealtime()
    ?.to(postRoom(postId))
    .emit(event, ...payload);
}

/** Whether `userId` has a socket open, so publishers can skip building events nobody receives. */
export function isUserConnected(userId: string): boolean {
  const members = getRealtime()?.sockets.adapter.rooms.get(userRoom(userId));
  return (members?.size ?? 0) > 0;
}

/**
 * Closes every socket of `userId`, e.g. once their account is deactivated: the handshake only
 * checks the account when a socket connects. The client gets `io server disconnect` and doesn't
 * reconnect on its own. A no-op when realtime isn't attached.
 */
export function disconnectUser(userId: string): void {
  getRealtime()?.in(userRoom(userId)).disconnectSockets(true);
}

/**
 * Awaits a realtime push, logging instead of throwing when it fails. Pushes run after the action
 * has committed (spec section 8), so a failure must never fail the request; the client catches
 * up on its next fetch.
 */
export async function publishSafely(action: string, push: Promise<void>): Promise<void> {
  try {
    await push;
  } catch (error) {
    console.error(`[realtime] ${action} failed`, error);
  }
}

/** The sockets subscribed to `postId`, grouped by their user. */
function subscribersByUser(io: RealtimeServer, postId: string): Map<string, RealtimeSocket[]> {
  const socketIds = io.sockets.adapter.rooms.get(postRoom(postId)) ?? new Set<string>();
  return [...socketIds].reduce((groups, socketId) => {
    const socket = io.sockets.sockets.get(socketId);
    if (!socket) return groups;
    const { userId } = socket.data;
    return new Map(groups).set(userId, [...(groups.get(userId) ?? []), socket]);
  }, new Map<string, RealtimeSocket[]>());
}

/**
 * Sends `event` to the sockets subscribed to `postId`, with a payload built for each of their
 * users, since what a post shows depends on the viewer. A `null` payload sends that user nothing.
 * A failure for one user is logged and doesn't stop the others. A no-op when realtime isn't
 * attached.
 */
export async function emitToPostSubscribers<E extends EventName>(
  postId: string,
  event: E,
  payloadFor: (userId: string) => Promise<EventPayload<E> | null>,
): Promise<void> {
  const io = getRealtime();
  if (!io) return;
  const pushes = [...subscribersByUser(io, postId)].map(([userId, sockets]) =>
    publishSafely(
      `${event} push to ${userId}`,
      payloadFor(userId).then((payload) => {
        if (payload === null) return;
        const args = [payload] as Parameters<ServerToClientEvents[E]>;
        for (const socket of sockets) socket.emit(event, ...args);
      }),
    ),
  );
  await Promise.all(pushes);
}
