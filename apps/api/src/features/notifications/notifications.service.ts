import type { NotificationDTO, Paginated } from '@odin/shared';
import { prisma } from '../../core/db.js';
import { keysetOrderBy, keysetWhere, toPage, type PageQuery } from '../../core/pagination.js';
import { postSelect, toPostDTO } from '../../core/postDto.js';
import { USER_SUMMARY_SELECT, toUserSummary } from '../../core/userDto.js';
import { visibleProfileWhere, visibleUserWhere } from '../../core/visibility.js';
import type { Prisma } from '../../generated/prisma/client.js';

/**
 * The viewer's notifications that are still worth showing: the actor must be visible as a profile
 * (a private requester stays listed), and any post must be live and by an author the viewer can
 * see. The list and the unread count share this, so the badge always matches the list.
 */
function shownNotificationsWhere(viewerId: string): Prisma.NotificationWhereInput {
  return {
    recipientId: viewerId,
    actor: visibleProfileWhere(viewerId),
    OR: [{ postId: null }, { post: { deletedAt: null, author: visibleUserWhere(viewerId) } }],
  };
}

function notificationSelect(viewerId: string) {
  return {
    id: true,
    type: true,
    readAt: true,
    createdAt: true,
    actor: { select: USER_SUMMARY_SELECT },
    post: { select: postSelect(viewerId) },
  } satisfies Prisma.NotificationSelect;
}

type NotificationRow = Prisma.NotificationGetPayload<{
  select: ReturnType<typeof notificationSelect>;
}>;

function toNotificationDTO(row: NotificationRow): NotificationDTO {
  return {
    id: row.id,
    type: row.type,
    actor: toUserSummary(row.actor),
    ...(row.post && { post: toPostDTO(row.post) }),
    read: row.readAt !== null,
    createdAt: row.createdAt.toISOString(),
  };
}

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

/** GET /notifications/unread-count: the bell badge. */
export function countUnread(viewerId: string): Promise<number> {
  return prisma.notification.count({
    where: { ...shownNotificationsWhere(viewerId), readAt: null },
  });
}

/**
 * POST /notifications/read: marks the given ids, or all when `ids` is omitted. Ids that are not
 * the viewer's are skipped silently, so the call can't reveal whether they exist. Already read
 * notifications keep their first read time.
 */
export async function markRead(viewerId: string, ids?: readonly string[]): Promise<void> {
  await prisma.notification.updateMany({
    where: { recipientId: viewerId, readAt: null, ...(ids && { id: { in: [...ids] } }) },
    data: { readAt: new Date() },
  });
}
