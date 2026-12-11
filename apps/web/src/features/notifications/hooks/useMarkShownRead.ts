import { useEffect, useRef } from 'react';
import { NOTIFICATION_READ_IDS_MAX } from '@odin/shared';
import type { NotificationDTO } from '@odin/shared';
import { markNotificationsRead } from '../api';
import { useUnreadCount } from '../useUnreadCount';

function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

/**
 * Marks the unread notifications the list has loaded read (spec 5.7), page by page as they
 * arrive, then refreshes the unread count. Each id is sent once, StrictMode included. A failed
 * call shows no toast (the list itself works and only the badge stays): its ids are sent
 * again with the next page. Calls are not aborted on unmount, so leaving early still lands.
 */
export function useMarkShownRead(items: readonly NotificationDTO[]): void {
  const { refresh } = useUnreadCount();
  const sentIds = useRef(new Set<string>());

  useEffect(() => {
    const ids = items
      .filter(({ read, id }) => !read && !sentIds.current.has(id))
      .map(({ id }) => id);
    for (const batch of chunk(ids, NOTIFICATION_READ_IDS_MAX)) {
      sentIds.current = new Set([...sentIds.current, ...batch]);
      markNotificationsRead(batch).then(refresh, () => {
        const failed = new Set(batch);
        sentIds.current = new Set([...sentIds.current].filter((id) => !failed.has(id)));
      });
    }
  }, [items, refresh]);
}
