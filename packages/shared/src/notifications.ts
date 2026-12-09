export const NOTIFICATION_TYPES = Object.freeze([
  'LIKE',
  'REPLY',
  'FOLLOW',
  'FOLLOW_REQUEST',
  'FOLLOW_ACCEPTED',
] as const);

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** The most notification ids one POST /notifications/read call may mark. */
export const NOTIFICATION_READ_IDS_MAX = 100;

/** POST /notifications/read: omitting `ids` marks every notification read. */
export interface MarkNotificationsReadRequest {
  ids?: string[];
}

/** GET /notifications/unread-count */
export interface UnreadCountResponse {
  count: number;
}
