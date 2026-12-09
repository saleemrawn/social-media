import type { NotificationDTO, Paginated } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { keysetOrderBy, keysetWhere, toPage, type PageQuery } from '../../core/pagination.js';
import { notificationSelect, toNotificationDTO } from './notifications.mapper.js';
import { shownNotificationsWhere } from './notifications.queries.js';
import { publishUnreadCount } from './notifications.realtime.js';

export { countUnread } from './notifications.queries.js';

/** GET /notifications: newest first. */
export async function listNotifications(
  viewerId: string,
  { cursor, limit }: PageQuery,
): Promise<Paginated<NotificationDTO>> {
  const rows = await prisma.notification.findMany({
    where: { AND: [shownNotificationsWhere(viewerId), keysetWhere(cursor, 'desc')] },
    orderBy: keysetOrderBy('desc'),
    take: limit + 1,
    select: notificationSelect(viewerId),
  });
  return toPage(rows, limit, toNotificationDTO);
}

/**
 * POST /notifications/read: marks the given ids, or all when `ids` is omitted. Ids that are not
 * the viewer's are skipped silently, so the call can't reveal whether they exist. Already read
 * notifications keep their first read time. The viewer's sockets get the new unread count.
 */
export async function markRead(viewerId: string, ids?: readonly string[]): Promise<void> {
  await prisma.notification.updateMany({
    where: { recipientId: viewerId, readAt: null, ...(ids && { id: { in: [...ids] } }) },
    data: { readAt: new Date() },
  });
  await publishUnreadCount(viewerId);
}
