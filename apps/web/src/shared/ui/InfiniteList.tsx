import type { ReactNode } from 'react';
import type { PaginatedList } from '@/shared/hooks/usePaginatedList';
import { useInfiniteScroll } from '@/shared/hooks/useInfiniteScroll';
import { Button } from './Button';
import { Spinner } from './Spinner';

export interface InfiniteListMessages {
  /** Announced while the first page loads. */
  loading: string;
  /** Announced while a later page loads. */
  loadingMore: string;
  /** Shown, with Try again, when the first page fails. */
  error: string;
  /** Shown below the list, with Try again, when a later page fails. */
  loadMoreError: string;
}

export interface InfiniteListProps<T extends { id: string }> {
  /** The state from `usePaginatedList`. */
  list: PaginatedList<T>;
  /** The accessible name of the list's region, e.g. "Feed". */
  label: string;
  renderItem: (item: T) => ReactNode;
  /** Shown once the first page has loaded with nothing in it. */
  empty: ReactNode;
  messages: InfiniteListMessages;
}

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

function CenteredSpinner({ label }: { label: string }) {
  return (
    <div className="flex justify-center py-6">
      <Spinner label={label} />
    </div>
  );
}

/**
 * A cursor-paginated list as a labelled region (spec section 11): the items, then whichever
 * state applies (first-page spinner or error, the empty state), and a sentinel that loads the
 * next page as it nears the viewport. A failed later page keeps the list and offers a retry.
 */
export function InfiniteList<T extends { id: string }>({
  list,
  label,
  renderItem,
  empty,
  messages,
}: InfiniteListProps<T>) {
  const sentinelRef = useInfiniteScroll(list.loadMore, {
    isEnabled: list.hasMore && !list.isLoadingMore && !list.hasLoadMoreFailed,
  });

  return (
    <section aria-label={label} aria-busy={list.status === 'loading' || list.isLoadingMore}>
      {/* An item added before the first page arrives sits above the states below. */}
      {list.items.length > 0 && (
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {list.items.map((item) => (
            <li key={item.id}>{renderItem(item)}</li>
          ))}
        </ul>
      )}
      {list.status === 'loading' && <CenteredSpinner label={messages.loading} />}
      {list.status === 'error' && <LoadError message={messages.error} onRetry={list.retry} />}
      {list.status === 'ready' && list.items.length === 0 && empty}
      {list.hasMore && <div ref={sentinelRef} />}
      {list.isLoadingMore && <CenteredSpinner label={messages.loadingMore} />}
      {list.hasLoadMoreFailed && (
        <LoadError message={messages.loadMoreError} onRetry={list.retry} />
      )}
    </section>
  );
}
