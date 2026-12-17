import { use, useEffect } from 'react';
import { PostSubscriptionContext } from './PostSubscriptionContext';

/** Joins ids for an effect dependency; post ids are UUIDs, so they never hold the separator. */
const SEPARATOR = ',';

/**
 * Keeps `postIds` subscribed (spec section 8) while the component is mounted, so their
 * `post:like_count` and `post:deleted` pushes arrive. Components rendering at once share one request, and a post
 * shown twice stays subscribed until both are gone. A new array each render is fine: only a
 * change of ids sends anything.
 */
export function usePostSubscription(postIds: readonly string[]): void {
  const subscriptions = use(PostSubscriptionContext);
  const key = postIds.join(SEPARATOR);

  useEffect(() => {
    if (subscriptions === null || key === '') return;
    const ids = key.split(SEPARATOR);
    subscriptions.retain(ids);
    return () => subscriptions.release(ids);
  }, [subscriptions, key]);
}
