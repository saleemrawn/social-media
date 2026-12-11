import { use, useEffect, useEffectEvent } from 'react';
import type { ServerToClientEvents } from '@odin/shared';
import { SocketContext } from './SocketContext';

/**
 * Calls `handler` for every `event` the server sends (spec section 8) while the socket is
 * connected. The latest `handler` is used, so it needn't be stable. Events sent while there
 * was no connection are lost: pair this with `useSocketConnect` to refetch what they'd change.
 */
export function useSocketEvent<E extends keyof ServerToClientEvents>(
  event: E,
  handler: ServerToClientEvents[E],
): void {
  const socket = use(SocketContext)?.socket ?? null;
  const onEvent = useEffectEvent((payload: Parameters<ServerToClientEvents[E]>[0]) => {
    (handler as (value: typeof payload) => void)(payload);
  });

  useEffect(() => {
    if (socket === null) return;
    // socket.io's listener types don't narrow over a generic event name.
    const listener = ((payload: Parameters<ServerToClientEvents[E]>[0]) => {
      onEvent(payload);
    }) as ServerToClientEvents[E];
    socket.on(event, listener as never);
    return () => {
      socket.off(event, listener as never);
    };
  }, [socket, event]);
}

/** Calls `handler` whenever the socket connects, reconnects included. */
export function useSocketConnect(handler: () => void): void {
  const connection = use(SocketContext);
  const onConnect = useEffectEvent(handler);

  useEffect(() => {
    if (connection !== null) onConnect();
  }, [connection]);
}
