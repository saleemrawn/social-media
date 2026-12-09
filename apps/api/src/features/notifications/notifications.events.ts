import type { NotificationType } from '@odin/shared';
import type { Db } from '../../core/db.js';
import { blockBetweenWhere } from '../../core/visibility.js';
import type { Prisma } from '../../generated/prisma/client.js';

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

/** A notification that was just stored: what `publishNotifications` needs to push it. */
export interface CreatedNotification {
  id: string;
  recipientId: string;
}

/**
 * Records a notification. Self-actions and blocked pairs never notify (spec 5.7), and give null.
 * Callers pass their transaction so the notification commits with the action that caused it, then
 * hand the result to `publishNotifications` once that transaction has committed (spec section 8).
 */
export async function createNotification(
  db: Db,
  event: NotificationEvent,
): Promise<CreatedNotification | null> {
  const { actorId, recipientId } = event;
  if (actorId === recipientId) return null;
  // Visibility already stops every action between a blocked pair; this covers a block that
  // lands while the action is in flight.
  const blocks = await db.block.count({ where: blockBetweenWhere(actorId, recipientId) });
  if (blocks > 0) return null;
  return db.notification.create({ data: { ...event }, select: { id: true, recipientId: true } });
}

function matchWhere(match: NotificationMatch): Prisma.NotificationWhereInput {
  const { types, actorId, recipientId, postId } = match;
  return { type: { in: [...types] }, actorId, recipientId, postId };
}

/** Removes the notifications of an action that was undone (spec 5.7: unfollow, deleted reply…). */
export async function removeNotifications(db: Db, match: NotificationMatch): Promise<void> {
  await db.notification.deleteMany({ where: matchWhere(match) });
}

/**
 * Changes the type of an action's notifications in place, keeping their id, time and read state:
 * an accepted follow request's FOLLOW_REQUEST becomes a FOLLOW (spec 5.7).
 */
export async function retypeNotifications(
  db: Db,
  match: NotificationMatch,
  type: NotificationType,
): Promise<void> {
  await db.notification.updateMany({ where: matchWhere(match), data: { type } });
}
