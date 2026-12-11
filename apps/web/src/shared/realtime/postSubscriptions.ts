import { POST_SUBSCRIPTIONS_MAX, REALTIME_EVENTS } from '@odin/shared';
import type { PostSubscriptionAck } from '@odin/shared';
import type { AppSocket } from './socket';

type SubscriptionEvent =
  typeof REALTIME_EVENTS.POST_SUBSCRIBE | typeof REALTIME_EVENTS.POST_UNSUBSCRIBE;

function isRefused(result: PostSubscriptionAck): boolean {
  return 'error' in result;
}

/**
 * The posts the app shows, kept subscribed on the realtime connection (spec section 8) so
 * their live counts arrive. Every component that shows a post retains it while mounted
 * (`usePostSubscription`), and this sends the server the difference:
 *
 * - Changes made in one tick go out together, so a list rendering at once sends one request.
 * - A post is held by a count, so two cards showing it keep it until both are gone.
 * - At most `POST_SUBSCRIPTIONS_MAX` are subscribed: the most recently retained, since new
 *   posts are the ones just scrolled into view. Leaving goes before joining, so the server's
 *   cap is never crossed.
 * - Each connect starts from no rooms (the server's socket is new), so `attach` sends all of
 *   them again. Nothing is sent while detached, since socket.io would replay it later.
 * - A refused request is undone locally, so the next change or connect sends it again.
 */
export class PostSubscriptions {
  /** How many holders each post has. The order is recency: the last retained come last. */
  private wanted: ReadonlyMap<string, number> = new Map();
  /** What this connection has been sent. */
  private subscribed: ReadonlySet<string> = new Set();
  private socket: AppSocket | null = null;
  /** Goes up on every attach, so an answer from an earlier connection is ignored. */
  private generation = 0;
  private isFlushScheduled = false;

  retain(postIds: readonly string[]): void {
    const next = new Map(this.wanted);
    for (const id of postIds) {
      const holders = next.get(id) ?? 0;
      next.delete(id);
      next.set(id, holders + 1);
    }
    this.wanted = next;
    this.scheduleFlush();
  }

  release(postIds: readonly string[]): void {
    const next = new Map(this.wanted);
    for (const id of postIds) {
      const holders = (next.get(id) ?? 0) - 1;
      if (holders > 0) next.set(id, holders);
      else next.delete(id);
    }
    this.wanted = next;
    this.scheduleFlush();
  }

  /** The socket (re)connected: its server side has no rooms yet. */
  attach(socket: AppSocket): void {
    this.socket = socket;
    this.generation += 1;
    this.subscribed = new Set();
    this.flush();
  }

  /** `socket` disconnected or closed: send nothing until the next attach. */
  detach(socket: AppSocket): void {
    if (this.socket === socket) this.socket = null;
  }

  private scheduleFlush(): void {
    if (this.isFlushScheduled) return;
    this.isFlushScheduled = true;
    queueMicrotask(() => {
      this.isFlushScheduled = false;
      this.flush();
    });
  }

  private flush(): void {
    if (this.socket === null) return;
    const target = new Set([...this.wanted.keys()].slice(-POST_SUBSCRIPTIONS_MAX));
    const leaving = [...this.subscribed].filter((id) => !target.has(id));
    const joining = [...target].filter((id) => !this.subscribed.has(id));
    this.subscribed = target;

    if (leaving.length > 0) this.send(REALTIME_EVENTS.POST_UNSUBSCRIBE, leaving);
    if (joining.length > 0) this.send(REALTIME_EVENTS.POST_SUBSCRIBE, joining);
  }

  private send(event: SubscriptionEvent, postIds: string[]): void {
    const generation = this.generation;
    this.socket?.emit(event, { postIds }, (result) => {
      if (generation !== this.generation || !isRefused(result)) return;
      this.undo(event, postIds);
    });
  }

  /** A refused request changed nothing on the server, so take it back here too. */
  private undo(event: SubscriptionEvent, postIds: readonly string[]): void {
    this.subscribed =
      event === REALTIME_EVENTS.POST_SUBSCRIBE
        ? new Set([...this.subscribed].filter((id) => !postIds.includes(id)))
        : new Set([...this.subscribed, ...postIds]);
  }
}
