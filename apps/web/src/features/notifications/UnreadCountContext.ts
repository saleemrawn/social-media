import { createContext } from 'react';

export interface UnreadCountContextValue {
  /** Unread notifications; 0 until the first count arrives. */
  count: number;
  /** Fetches the count again, e.g. after marking notifications read. */
  refresh: () => void;
}

/** Provided by `UnreadCountProvider`; read it with `useUnreadCount`. */
export const UnreadCountContext = createContext<UnreadCountContextValue | null>(null);
