import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { fetchUnreadCount } from './api';
import { UnreadCountContext } from './UnreadCountContext';

/**
 * The signed-in user's unread notification count, for the nav badge and the notifications
 * page. It is fetched on mount and on `refresh`; B11 sets it from `notification:unread_count`
 * here too. A failed fetch keeps the last count: the badge is background information, so it
 * shows no toast.
 */
export function UnreadCountProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchUnreadCount(controller.signal).then(
      (next) => {
        if (!controller.signal.aborted) setCount(next);
      },
      () => {
        // Keep the last count; the next refresh (or B11's push) corrects it.
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const refresh = useCallback(() => setAttempt((current) => current + 1), []);
  const value = useMemo(() => ({ count, refresh }), [count, refresh]);

  return <UnreadCountContext value={value}>{children}</UnreadCountContext>;
}
