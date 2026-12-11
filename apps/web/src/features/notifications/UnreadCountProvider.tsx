import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { REALTIME_EVENTS } from '@odin/shared';
import { useSocketConnect, useSocketEvent } from '@/shared/realtime';
import { fetchUnreadCount } from './api';
import { UnreadCountContext } from './UnreadCountContext';

/**
 * The signed-in user's unread notification count, for the nav badge and the notifications
 * page. It is fetched on mount, on `refresh` and whenever the socket (re)connects, since
 * pushes sent while it was down are lost, and set from every `notification:unread_count`
 * push (spec section 8). A failed fetch keeps the last count: the badge is background
 * information, so it shows no toast.
 */
export function UnreadCountProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const [attempt, setAttempt] = useState(0);
  /** Pushes received so far, so a fetch answered after a push can be told apart. */
  const pushes = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const pushesAtStart = pushes.current;
    fetchUnreadCount(controller.signal).then(
      (next) => {
        // A push that arrived meanwhile is at least as recent as this answer.
        if (!controller.signal.aborted && pushes.current === pushesAtStart) setCount(next);
      },
      () => {
        // Keep the last count; the next refresh or push corrects it.
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const refresh = useCallback(() => setAttempt((current) => current + 1), []);

  useSocketEvent(REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT, (event) => {
    pushes.current += 1;
    setCount(event.count);
  });
  useSocketConnect(refresh);

  const value = useMemo(() => ({ count, refresh }), [count, refresh]);

  return <UnreadCountContext value={value}>{children}</UnreadCountContext>;
}
