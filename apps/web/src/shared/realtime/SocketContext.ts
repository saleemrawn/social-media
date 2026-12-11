import { createContext } from 'react';
import type { AppSocket } from './socket';

/** The connected socket, and which connect of it this is (1 for the first). */
export interface SocketConnection {
  socket: AppSocket;
  /** Goes up on every (re)connect, so hooks can react to one. */
  connection: number;
}

/**
 * Provided by `SocketProvider`: null while signed out or not connected yet. Read it through
 * `useSocketEvent` and `useSocketConnect`.
 */
export const SocketContext = createContext<SocketConnection | null>(null);
