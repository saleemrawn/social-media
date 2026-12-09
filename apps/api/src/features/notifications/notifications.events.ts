import type { NotificationType } from '@odin/shared';
import type { Db } from '../../core/db.js';

/** What happened, by whom, to whom: the source action of a notification (spec 5.7). */
export interface NotificationEvent {
  type: NotificationType;
  actorId: string;
  recipientId: string;
  postId?: string;
}

/** Which notifications an undone action takes away: always one actor's, of the given types. */
export interface NotificationMatch {
  types: readonly NotificationType[];
  actorId: string;
  recipientId?: string;
  postId?: string;
}

/**
 * Records a notification. Self-actions never notify (spec 5.7). Callers pass their transaction so
 * the notification commits with the action that caused it.
 */
export async function createNotification(db: Db, event: NotificationEvent): Promise<void> {
  if (event.actorId === event.recipientId) return;
  await db.notification.create({ data: { ...event } });
}

/** Removes the notifications of an action that was undone (spec 5.7: unfollow, deleted reply…). */
export async function removeNotifications(db: Db, match: NotificationMatch): Promise<void> {
  const { types, actorId, recipientId, postId } = match;
  await db.notification.deleteMany({
    where: { type: { in: [...types] }, actorId, recipientId, postId },
  });
}
