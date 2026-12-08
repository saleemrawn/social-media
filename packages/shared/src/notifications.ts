export const NOTIFICATION_TYPES = Object.freeze([
  'LIKE',
  'REPLY',
  'FOLLOW',
  'FOLLOW_REQUEST',
  'FOLLOW_ACCEPTED',
] as const);

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
