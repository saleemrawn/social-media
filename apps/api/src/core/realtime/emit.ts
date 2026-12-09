import type { ServerToClientEvents } from '@odin/shared';
import { getRealtime, userRoom } from './server.js';

type EventName = keyof ServerToClientEvents;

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

/** Whether `userId` has a socket open, so publishers can skip building events nobody receives. */
export function isUserConnected(userId: string): boolean {
  const members = getRealtime()?.sockets.adapter.rooms.get(userRoom(userId));
  return (members?.size ?? 0) > 0;
}
