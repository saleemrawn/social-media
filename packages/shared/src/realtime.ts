import type { ErrorCode } from './errors.js';
import type { UnreadCountResponse } from './notifications.js';
import type { NotificationDTO } from './types.js';

/** socket.io event names (spec section 8). */
export const REALTIME_EVENTS = Object.freeze({
  NOTIFICATION_NEW: 'notification:new',
  NOTIFICATION_UNREAD_COUNT: 'notification:unread_count',
} as const);

/** `notification:new`: one new notification, as the recipient's list would show it. */
export interface NotificationNewEvent {
  notification: NotificationDTO;
}

/** Events the server sends, typed for socket.io's `Server` and `Socket` generics. */
export interface ServerToClientEvents {
  [REALTIME_EVENTS.NOTIFICATION_NEW]: (event: NotificationNewEvent) => void;
  [REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT]: (event: UnreadCountResponse) => void;
}

/** Events the client sends. `post:subscribe` and `post:unsubscribe` come in build step A11. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ClientToServerEvents {}

/** The `data` of a `connect_error` when the server refuses the handshake. */
export interface RealtimeErrorData {
  code: ErrorCode;
  message: string;
}
