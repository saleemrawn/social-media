import {
  ERROR_CODES,
  POST_SUBSCRIPTIONS_MAX,
  REALTIME_EVENTS,
  parsePostSubscription,
  type ErrorCode,
  type PostSubscriptionAck,
} from '@odin/shared';
import { prisma } from '../db.js';
import { livePostWhere } from '../visibility.js';
import { postIdsIn, postRoom } from './rooms.js';
import type { RealtimeSocket } from './server.js';

type Ack = (result: PostSubscriptionAck) => void;

const INTERNAL_ERROR_MESSAGE = 'Something went wrong';
const TOO_MANY_MESSAGE = `A connection can follow at most ${POST_SUBSCRIPTIONS_MAX} posts; unsubscribe from some first`;

function errorAck(code: ErrorCode, message: string): PostSubscriptionAck {
  return { error: { code, message } };
}

/** The client's acknowledgement callback, or a no-op when it sent none. */
function ackFrom(value: unknown): Ack {
  return typeof value === 'function' ? (value as Ack) : () => undefined;
}

/**
 * Joins the rooms of the posts in `postIds` that are live and visible to the socket's user. A
 * request that would leave the socket in more than `POST_SUBSCRIPTIONS_MAX` post rooms joins none.
 */
async function joinVisiblePosts(
  socket: RealtimeSocket,
  postIds: readonly string[],
): Promise<PostSubscriptionAck> {
  const visible = await prisma.post.findMany({
    where: { id: { in: [...postIds] }, ...livePostWhere(socket.data.userId) },
    select: { id: true },
  });
  const visibleIds = visible.map((post) => post.id);
  // Checked after the lookup with no await before the join, so concurrent requests can't both pass.
  const total = new Set([...postIdsIn(socket.rooms), ...visibleIds]).size;
  if (total > POST_SUBSCRIPTIONS_MAX) {
    return errorAck(ERROR_CODES.VALIDATION_ERROR, TOO_MANY_MESSAGE);
  }
  await socket.join(visibleIds.map(postRoom));
  return { postIds: visibleIds };
}

async function onSubscribe(socket: RealtimeSocket, payload: unknown, ack: Ack): Promise<void> {
  const request = parsePostSubscription(payload);
  if (!request.ok) {
    ack(errorAck(ERROR_CODES.VALIDATION_ERROR, request.message));
    return;
  }
  try {
    ack(await joinVisiblePosts(socket, request.postIds));
  } catch (error) {
    console.error(`[realtime] post:subscribe failed for ${socket.data.userId}`, error);
    ack(errorAck(ERROR_CODES.INTERNAL_ERROR, INTERNAL_ERROR_MESSAGE));
  }
}

async function onUnsubscribe(socket: RealtimeSocket, payload: unknown, ack: Ack): Promise<void> {
  const request = parsePostSubscription(payload);
  if (!request.ok) {
    ack(errorAck(ERROR_CODES.VALIDATION_ERROR, request.message));
    return;
  }
  for (const postId of request.postIds) await socket.leave(postRoom(postId));
  ack({ postIds: request.postIds });
}

/**
 * `post:subscribe` and `post:unsubscribe` (spec section 8): a client follows the like counts and
 * the deletion of the posts it shows. Only rooms for posts the user can see are joined, and every request is
 * answered through the acknowledgement callback when the client sends one.
 */
export function registerPostSubscriptions(socket: RealtimeSocket): void {
  socket.on(REALTIME_EVENTS.POST_SUBSCRIBE, (payload: unknown, ack: unknown) => {
    void onSubscribe(socket, payload, ackFrom(ack));
  });
  socket.on(REALTIME_EVENTS.POST_UNSUBSCRIBE, (payload: unknown, ack: unknown) => {
    void onUnsubscribe(socket, payload, ackFrom(ack));
  });
}
