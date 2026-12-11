import { Composer, PostCard } from '@/features/posts';
import { usePaginatedList } from '@/shared/hooks/usePaginatedList';
import { useInfiniteScroll } from '@/shared/hooks/useInfiniteScroll';
import { Button, EmptyState, Spinner } from '@/shared/ui';
import { fetchFeed } from '../api';

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <p className="text-zinc-600 dark:text-zinc-400">{message}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

function CenteredSpinner({ label }: { label?: string }) {
  return (
    <div className="flex justify-center py-6">
      <Spinner label={label} />
    </div>
  );
}

/**
 * The home feed with the composer on top (spec 5.3, section 11): the viewer's own and their
 * followees' top-level posts, newest first. The next page loads as the end of the list nears
 * the viewport, and a post the viewer publishes appears at the top straight away.
 */
export function HomePage() {
  const feed = usePaginatedList(fetchFeed);
  const sentinelRef = useInfiniteScroll(feed.loadMore, {
    isEnabled: feed.hasMore && !feed.isLoadingMore && !feed.hasLoadMoreFailed,
  });

  return (
    <>
      <h1 className="border-b border-zinc-200 px-4 py-3 text-xl font-bold dark:border-zinc-800">
        Home
      </h1>
      <Composer onPosted={feed.prepend} />
      <section aria-label="Feed" aria-busy={feed.status === 'loading' || feed.isLoadingMore}>
        {/* A post published before the first page arrives sits above the states below. */}
        {feed.items.length > 0 && (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {feed.items.map((post) => (
              <li key={post.id}>
                <PostCard post={post} />
              </li>
            ))}
          </ul>
        )}
        {feed.status === 'loading' && <CenteredSpinner label="Loading feed" />}
        {feed.status === 'error' && (
          <LoadError message="Couldn't load your feed." onRetry={feed.retry} />
        )}
        {feed.status === 'ready' && feed.items.length === 0 && (
          <EmptyState title="Your feed is empty">
            Posts from you and the people you follow show up here.
          </EmptyState>
        )}
        {feed.hasMore && <div ref={sentinelRef} />}
        {feed.isLoadingMore && <CenteredSpinner label="Loading more posts" />}
        {feed.hasLoadMoreFailed && (
          <LoadError message="Couldn't load more posts." onRetry={feed.retry} />
        )}
      </section>
    </>
  );
}
