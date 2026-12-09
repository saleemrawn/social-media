import { REALTIME_EVENTS } from '@odin/shared';
import { emitToUser, isUserConnected } from '../../core/realtime/index.js';
import type { CreatedNotification } from './notifications.events.js';
import { countUnread, findShownNotification } from './notifications.queries.js';

/**
 * Realtime pushes for notifications (spec section 8). Callers await these after their transaction
 * commits. A failed push is logged, never thrown: the action has already happened, and the client
 * catches up on its next fetch.
 */

async function pushUnreadCount(userId: string): Promise<void> {
  const count = await countUnread(userId);
  emitToUser(userId, REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT, { count });
}

/** Each notification as the recipient's list shows it (hidden ones are skipped), then the count. */
async function pushToRecipient(recipientId: string, ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    const notification = await findShownNotification(recipientId, id);
    if (notification) emitToUser(recipientId, REALTIME_EVENTS.NOTIFICATION_NEW, { notification });
  }
  await pushUnreadCount(recipientId);
}

function idsByRecipient(created: readonly CreatedNotification[]): Map<string, string[]> {
  return created.reduce((groups, { id, recipientId }) => {
    const ids = groups.get(recipientId) ?? [];
    return new Map(groups).set(recipientId, [...ids, id]);
  }, new Map<string, string[]>());
}

async function logFailure(action: string, push: Promise<void>): Promise<void> {
  try {
    await push;
  } catch (error) {
    console.error(`[realtime] ${action} failed`, error);
  }
}

/**
 * Pushes `notification:new` and `notification:unread_count` for what `createNotification`
 * returned. Nulls (skipped notifications) are ignored, and recipients with no socket open cost no
 * queries.
 */
export async function publishNotifications(
  created: readonly (CreatedNotification | null)[],
): Promise<void> {
  const stored = created.filter((item): item is CreatedNotification => item !== null);
  const groups = idsByRecipient(stored);
  for (const [recipientId, ids] of groups) {
    if (!isUserConnected(recipientId)) continue;
    await logFailure(`notification push to ${recipientId}`, pushToRecipient(recipientId, ids));
  }
}

/** Pushes `notification:unread_count` to `userId`, e.g. after a mark-read. */
export async function publishUnreadCount(userId: string): Promise<void> {
  if (!isUserConnected(userId)) return;
  await logFailure(`unread count push to ${userId}`, pushUnreadCount(userId));
}
