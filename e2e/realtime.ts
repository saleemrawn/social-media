import type { Page } from '@playwright/test';

/**
 * socket.io packets as they cross the WebSocket: `40…` is CONNECT, `42[event, data]` an event
 * and `43{id}[result]` the acknowledgement of one the client sent.
 */
const CONNECT_PACKET = '40';
const EVENT_PACKET = '42';
const ACK_PACKET = /^43\d+(\[.*\])$/s;

export interface SocketWatcher {
  /** Resolves once the page's socket.io connection is up. */
  connected: Promise<void>;
  /** Resolves with the data of the next `event` the server pushes to the page. */
  nextEvent: <T>(event: string) => Promise<T>;
  /** Resolves once the server has acknowledged a `post:subscribe` that includes `postId`. */
  subscribedTo: (postId: string) => Promise<void>;
}

interface Waiter {
  event: string;
  resolve: (data: unknown) => void;
}

interface SubscriptionWaiter {
  postId: string;
  resolve: () => void;
}

/** The post ids in a subscribe acknowledgement (`{ postIds }`), or none for anything else. */
function acknowledgedPostIds(payload: string): readonly string[] {
  const match = ACK_PACKET.exec(payload);
  if (!match?.[1]) return [];
  const [result] = JSON.parse(match[1]) as [unknown];
  const postIds = (result as { postIds?: unknown } | null)?.postIds;
  return Array.isArray(postIds) ? postIds.filter((id): id is string => typeof id === 'string') : [];
}

/**
 * Watches the app's realtime connection (spec section 8) from the outside, so a spec can wait
 * for the socket before acting, then check what the server pushed. Call it before the
 * navigation that opens the socket: Playwright reports a WebSocket only as it is created.
 */
export function watchSocket(page: Page): SocketWatcher {
  let markConnected = () => {};
  const connected = new Promise<void>((resolve) => {
    markConnected = resolve;
  });
  let waiters: readonly Waiter[] = [];
  let subscribed: ReadonlySet<string> = new Set();
  let subscriptionWaiters: readonly SubscriptionWaiter[] = [];

  function markSubscribed(postIds: readonly string[]): void {
    subscribed = new Set([...subscribed, ...postIds]);
    const ready = subscriptionWaiters.filter((waiter) => subscribed.has(waiter.postId));
    subscriptionWaiters = subscriptionWaiters.filter((waiter) => !subscribed.has(waiter.postId));
    ready.forEach((waiter) => waiter.resolve());
  }

  page.on('websocket', (socket) => {
    if (!new URL(socket.url()).pathname.startsWith('/socket.io/')) return;
    socket.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string') return;
      if (payload.startsWith(CONNECT_PACKET)) markConnected();
      markSubscribed(acknowledgedPostIds(payload));
      if (!payload.startsWith(EVENT_PACKET)) return;
      const [event, data] = JSON.parse(payload.slice(EVENT_PACKET.length)) as [string, unknown];
      const matching = waiters.filter((waiter) => waiter.event === event);
      waiters = waiters.filter((waiter) => waiter.event !== event);
      matching.forEach((waiter) => waiter.resolve(data));
    });
  });

  return {
    connected,
    nextEvent: <T>(event: string) =>
      new Promise<T>((resolve) => {
        waiters = [...waiters, { event, resolve: (data) => resolve(data as T) }];
      }),
    subscribedTo: (postId: string) =>
      new Promise<void>((resolve) => {
        if (subscribed.has(postId)) resolve();
        else subscriptionWaiters = [...subscriptionWaiters, { postId, resolve }];
      }),
  };
}
