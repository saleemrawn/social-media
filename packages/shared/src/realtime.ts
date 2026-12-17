import type { ApiErrorBody, ErrorCode } from './errors.js';
import type { UnreadCountResponse } from './notifications.js';
import type { NotificationDTO } from './types.js';

/** socket.io event names (spec section 8). */
export const REALTIME_EVENTS = Object.freeze({
  NOTIFICATION_NEW: 'notification:new',
  NOTIFICATION_UNREAD_COUNT: 'notification:unread_count',
  FEED_NEW_POST: 'feed:new_post',
  POST_LIKE_COUNT: 'post:like_count',
  POST_DELETED: 'post:deleted',
  POST_SUBSCRIBE: 'post:subscribe',
  POST_UNSUBSCRIBE: 'post:unsubscribe',
} as const);

/** The most post rooms one socket may be subscribed to at a time. */
export const POST_SUBSCRIPTIONS_MAX = 100;

/** `notification:new`: one new notification, as the recipient's list would show it. */
export interface NotificationNewEvent {
  notification: NotificationDTO;
}

/** `feed:new_post`: someone the recipient follows wrote a top-level post. */
export interface FeedNewPostEvent {
  postId: string;
  authorId: string;
}

/** `post:like_count`: a subscribed post's like count, counted as the recipient sees it. */
export interface PostLikeCountEvent {
  postId: string;
  likeCount: number;
}

/** `post:deleted`: a subscribed post was deleted by its author. */
export interface PostDeletedEvent {
  postId: string;
}

/** `post:subscribe` and `post:unsubscribe`. */
export interface PostSubscriptionRequest {
  postIds: string[];
}

/**
 * The acknowledgement of `post:subscribe` (the visible posts now subscribed) and
 * `post:unsubscribe` (the posts left), or an error for a refused request.
 */
export type PostSubscriptionAck = PostSubscriptionRequest | ApiErrorBody;

/** Events the server sends, typed for socket.io's `Server` and `Socket` generics. */
export interface ServerToClientEvents {
  [REALTIME_EVENTS.NOTIFICATION_NEW]: (event: NotificationNewEvent) => void;
  [REALTIME_EVENTS.NOTIFICATION_UNREAD_COUNT]: (event: UnreadCountResponse) => void;
  [REALTIME_EVENTS.FEED_NEW_POST]: (event: FeedNewPostEvent) => void;
  [REALTIME_EVENTS.POST_LIKE_COUNT]: (event: PostLikeCountEvent) => void;
  [REALTIME_EVENTS.POST_DELETED]: (event: PostDeletedEvent) => void;
}

/** Events the client sends. The server answers each through the acknowledgement callback. */
export interface ClientToServerEvents {
  [REALTIME_EVENTS.POST_SUBSCRIBE]: (
    request: PostSubscriptionRequest,
    ack: (result: PostSubscriptionAck) => void,
  ) => void;
  [REALTIME_EVENTS.POST_UNSUBSCRIBE]: (
    request: PostSubscriptionRequest,
    ack: (result: PostSubscriptionAck) => void,
  ) => void;
}

/** The `data` of a `connect_error` when the server refuses the handshake. */
export interface RealtimeErrorData {
  code: ErrorCode;
  message: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PostSubscriptionParseResult =
  { ok: true; postIds: string[] } | { ok: false; message: string };

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/**
 * Checks a `post:subscribe` or `post:unsubscribe` payload from the client: an object whose
 * `postIds` holds 1 to `POST_SUBSCRIPTIONS_MAX` UUIDs. Repeated ids are dropped.
 */
export function parsePostSubscription(value: unknown): PostSubscriptionParseResult {
  const postIds: unknown =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>).postIds
      : undefined;
  if (!Array.isArray(postIds)) return { ok: false, message: 'postIds must be a list of post ids' };
  if (postIds.length === 0) return { ok: false, message: 'postIds cannot be empty' };
  if (postIds.length > POST_SUBSCRIPTIONS_MAX) {
    return { ok: false, message: `postIds can hold at most ${POST_SUBSCRIPTIONS_MAX} ids` };
  }
  if (!postIds.every(isUuid)) return { ok: false, message: 'Every post id must be a UUID' };
  return { ok: true, postIds: [...new Set(postIds)] };
}
