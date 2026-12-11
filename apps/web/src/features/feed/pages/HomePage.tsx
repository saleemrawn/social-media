import { Composer, PostCard } from '@/features/posts';
import { usePaginatedList } from '@/shared/hooks/usePaginatedList';
import { EmptyState, InfiniteList } from '@/shared/ui';
import type { InfiniteListMessages } from '@/shared/ui';
import { fetchFeed } from '../api';

const FEED_MESSAGES: InfiniteListMessages = {
  loading: 'Loading feed',
  loadingMore: 'Loading more posts',
  error: "Couldn't load your feed.",
  loadMoreError: "Couldn't load more posts.",
};

/**
 * The home feed with the composer on top (spec 5.3, section 11): the viewer's own and their
 * followees' top-level posts, newest first. The next page loads as the end of the list nears
 * the viewport, and a post the viewer publishes appears at the top straight away.
 */
export function HomePage() {
  const feed = usePaginatedList(fetchFeed);

  return (
    <>
      <h1 className="border-b border-zinc-200 px-4 py-3 text-xl font-bold dark:border-zinc-800">
        Home
      </h1>
      <Composer onPosted={feed.prepend} />
      <InfiniteList
        list={feed}
        label="Feed"
        renderItem={(post) => <PostCard post={post} />}
        empty={
          <EmptyState title="Your feed is empty">
            Posts from you and the people you follow show up here.
          </EmptyState>
        }
        messages={FEED_MESSAGES}
      />
    </>
  );
}
