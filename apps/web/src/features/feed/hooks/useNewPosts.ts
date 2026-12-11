import { useState } from 'react';
import { REALTIME_EVENTS } from '@odin/shared';
import { useSocketEvent } from '@/shared/realtime';

/**
 * The posts written since the feed loaded (`feed:new_post`, spec section 8), for the "new
 * posts" banner. Each post counts once, and one the feed already shows (e.g. it came with the
 * first page) not at all. Pushes sent while disconnected are lost, so they aren't counted.
 */
export function useNewPosts(shownPosts: readonly { id: string }[]) {
  const [postIds, setPostIds] = useState<readonly string[]>([]);

  useSocketEvent(REALTIME_EVENTS.FEED_NEW_POST, ({ postId }) => {
    setPostIds((current) => (current.includes(postId) ? current : [...current, postId]));
  });

  const shownIds = new Set(shownPosts.map(({ id }) => id));
  const count = postIds.filter((id) => !shownIds.has(id)).length;

  return { count, clear: () => setPostIds([]) };
}
