import type { NotificationDTO } from '@odin/shared';
import { postSelect, toPostDTO } from '../../core/postDto.js';
import { USER_SUMMARY_SELECT, toUserSummary } from '../../core/userDto.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** The columns a NotificationDTO needs, with the post (if any) as `viewerId` sees it. */
export function notificationSelect(viewerId: string) {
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

export function toNotificationDTO(row: NotificationRow): NotificationDTO {
  return {
    id: row.id,
    type: row.type,
    actor: toUserSummary(row.actor),
    ...(row.post && { post: toPostDTO(row.post) }),
    read: row.readAt !== null,
    createdAt: row.createdAt.toISOString(),
  };
}
