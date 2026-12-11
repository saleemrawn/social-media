import type { Page } from '@playwright/test';

/** socket.io packets as they cross the WebSocket: `40…` is CONNECT, `42[event, data]` an event. */
const CONNECT_PACKET = '40';
const EVENT_PACKET = '42';

export interface SocketWatcher {
  /** Resolves once the page's socket.io connection is up. */
  connected: Promise<void>;
  /** Resolves with the data of the next `event` the server pushes to the page. */
  nextEvent: <T>(event: string) => Promise<T>;
}

interface Waiter {
  event: string;
  resolve: (data: unknown) => void;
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

  page.on('websocket', (socket) => {
    if (!new URL(socket.url()).pathname.startsWith('/socket.io/')) return;
    socket.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string') return;
      if (payload.startsWith(CONNECT_PACKET)) markConnected();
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
  };
}
