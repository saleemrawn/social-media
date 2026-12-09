import type { NotificationDTO } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { visibleProfileWhere, visibleUserWhere } from '../../core/visibility.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { notificationSelect, toNotificationDTO } from './notifications.mapper.js';

/**
 * The viewer's notifications that are still worth showing: the actor must be visible as a profile
 * (a private requester stays listed), and any post must be live and by an author the viewer can
 * see. The list and the unread count share this, so the badge always matches the list.
 */
export function shownNotificationsWhere(viewerId: string): Prisma.NotificationWhereInput {
  return {
    recipientId: viewerId,
    actor: visibleProfileWhere(viewerId),
    OR: [{ postId: null }, { post: { deletedAt: null, author: visibleUserWhere(viewerId) } }],
  };
}

/**
 * One of the viewer's notifications, built for the viewer, unless the list would hide it. Realtime
 * pushes use it so they never show what GET /notifications wouldn't.
 */
export async function findShownNotification(
  viewerId: string,
  id: string,
): Promise<NotificationDTO | null> {
  const row = await prisma.notification.findFirst({
    where: { AND: [shownNotificationsWhere(viewerId), { id }] },
    select: notificationSelect(viewerId),
  });
  return row && toNotificationDTO(row);
}

/** GET /notifications/unread-count: the bell badge. */
export function countUnread(viewerId: string): Promise<number> {
  return prisma.notification.count({
    where: { ...shownNotificationsWhere(viewerId), readAt: null },
  });
}
