import type {
  MarkNotificationsReadRequest,
  NotificationDTO,
  Paginated,
  UnreadCountResponse,
} from '@odin/shared';
import { api, withCursor } from '@/shared/api';

/** One page of the viewer's notifications, newest first (spec 5.7). */
export function fetchNotifications(
  cursor: string | null,
  signal: AbortSignal,
): Promise<Paginated<NotificationDTO>> {
  return api.get<Paginated<NotificationDTO>>(withCursor('/notifications', cursor), { signal });
}

/** How many notifications are unread, counted over the set the list shows. */
export async function fetchUnreadCount(signal: AbortSignal): Promise<number> {
  const { count } = await api.get<UnreadCountResponse>('/notifications/unread-count', { signal });
  return count;
}

/** Marks these notifications read (1 to `NOTIFICATION_READ_IDS_MAX` ids). */
export function markNotificationsRead(ids: readonly string[]): Promise<void> {
  const body: MarkNotificationsReadRequest = { ids: [...ids] };
  return api.post<void>('/notifications/read', body);
}
