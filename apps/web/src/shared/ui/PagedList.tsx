import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { PaginatedList } from '@/shared/hooks/usePaginatedList';
import { classNames } from '@/shared/utils/classNames';
import { focusOnMount } from '@/shared/utils/focusOnMount';
import { Button } from './Button';
import { Spinner } from './Spinner';
import { CARD } from './styles';

/**
 * `cards`: each item on its own card, for posts and notifications. `grouped`: the whole list on
 * one card with dividers, for rows of people.
 */
export type PagedListLayout = 'cards' | 'grouped';

export interface PagedListMessages {
  /** Announced while the first page loads. */
  loading: string;
  /** The View more button's label while a later page loads. */
  loadingMore: string;
  /** Shown, with Try again, when the first page fails. */
  error: string;
  /** Shown below the list, with Try again, when a later page fails. */
  loadMoreError: string;
}

export interface PagedListProps<T extends { id: string }> {
  /** The state from `usePaginatedList`. */
  list: PaginatedList<T>;
  /** The accessible name of the list's region, e.g. "Feed". */
  label: string;
  renderItem: (item: T) => ReactNode;
  /** Shown once the first page has loaded with nothing in it. */
  empty: ReactNode;
  messages: PagedListMessages;
  layout?: PagedListLayout;
}

const LIST_CLASSES: Readonly<Record<PagedListLayout, string>> = {
  cards: 'flex flex-col gap-2.5',
  grouped: classNames(CARD, 'divide-y divide-line overflow-hidden'),
};

const ITEM_CLASSES: Readonly<Record<PagedListLayout, string>> = {
  cards: CARD,
  grouped: '',
};

const ITEM_FOCUS_CLASSES: Readonly<Record<PagedListLayout, string>> = {
  cards: 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  grouped: 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
};

interface LoadErrorProps {
  message: string;
  onRetry: () => void;
  /** Focus Try again on mount, when it replaces the button that was clicked. */
  isFocused?: boolean;
}

function LoadError({ message, onRetry, isFocused = false }: LoadErrorProps) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <p className="text-ink-muted">{message}</p>
      <Button
        ref={isFocused ? focusOnMount : undefined}
        variant="secondary"
        size="sm"
        onClick={onRetry}
      >
        Try again
      </Button>
    </div>
  );
}

/** The id of the item after `afterId`: the first of the batch loaded after it. */
function itemAfter<T extends { id: string }>(items: readonly T[], afterId: string | null) {
  if (afterId === null) return null;
  const index = items.findIndex((item) => item.id === afterId);
  return index === -1 ? null : (items[index + 1]?.id ?? null);
}

/**
 * A cursor-paginated list as a labelled region (spec section 11): the items, then whichever
 * state applies (first-page spinner or error, the empty state), and a View more button that
 * loads the next page. The first item of a batch it loads takes the focus, so keyboard and
 * screen reader users land on the new content, even once the button is gone. A failed later
 * page keeps the list and offers a retry in the button's place. When an item is removed, the
 * one that took its place gets the focus, or the region once nothing is left.
 */
export function PagedList<T extends { id: string }>({
  list,
  label,
  renderItem,
  empty,
  messages,
  layout = 'cards',
}: PagedListProps<T>) {
  // The last item shown when View more was clicked; the one after it opens the new batch. An
  // id rather than an index, so a post prepended meanwhile doesn't move the target.
  const [lastIdBeforeLoad, setLastIdBeforeLoad] = useState<string | null>(null);
  const firstNewId = itemAfter(list.items, lastIdBeforeLoad);
  // Each click focuses once, so a later reload that brings the same items back leaves it alone.
  const shouldFocusRef = useRef(false);
  const focusFirstNew = useCallback((element: HTMLLIElement | null) => {
    if (element === null || !shouldFocusRef.current) return;
    shouldFocusRef.current = false;
    element.focus();
  }, []);

  const { removal } = list;
  const regionRef = useRef<HTMLElement>(null);
  const itemsRef = useRef<HTMLUListElement>(null);

  const focusAfterRemoval = useEffectEvent((neighbourId: string | null) => {
    const index = list.items.findIndex((item) => item.id === neighbourId);
    const neighbour = itemsRef.current?.children.item(index);
    (neighbour instanceof HTMLElement ? neighbour : regionRef.current)?.focus();
  });
  // Only a new removal moves the focus, not a later change to the items.
  useEffect(() => {
    if (removal !== null) focusAfterRemoval(removal.neighbourId);
  }, [removal]);

  function viewMore(): void {
    shouldFocusRef.current = true;
    setLastIdBeforeLoad(list.items.at(-1)?.id ?? null);
    list.loadMore();
  }

  return (
    <section
      ref={regionRef}
      aria-label={label}
      aria-busy={list.status === 'loading' || list.isLoadingMore}
      tabIndex={removal?.neighbourId === null ? -1 : undefined}
      className={ITEM_FOCUS_CLASSES.cards}
    >
      {/* An item added before the first page arrives sits above the states below. */}
      {list.items.length > 0 && (
        <ul ref={itemsRef} className={LIST_CLASSES[layout]}>
          {list.items.map((item) =>
            item.id === firstNewId || item.id === removal?.neighbourId ? (
              <li
                key={item.id}
                ref={item.id === firstNewId ? focusFirstNew : undefined}
                tabIndex={-1}
                className={classNames(ITEM_CLASSES[layout], ITEM_FOCUS_CLASSES[layout])}
              >
                {renderItem(item)}
              </li>
            ) : (
              <li key={item.id} className={ITEM_CLASSES[layout] || undefined}>
                {renderItem(item)}
              </li>
            ),
          )}
        </ul>
      )}
      {list.status === 'loading' && (
        <div className="flex justify-center py-6">
          <Spinner label={messages.loading} />
        </div>
      )}
      {list.status === 'error' && <LoadError message={messages.error} onRetry={list.retry} />}
      {list.status === 'ready' && list.items.length === 0 && !list.hasMore && empty}
      {list.hasMore && !list.hasLoadMoreFailed && (
        <div className="flex justify-center px-4 py-4">
          <Button variant="secondary" size="sm" isLoading={list.isLoadingMore} onClick={viewMore}>
            {list.isLoadingMore ? messages.loadingMore : 'View more'}
          </Button>
        </div>
      )}
      {list.hasLoadMoreFailed && (
        <LoadError message={messages.loadMoreError} onRetry={list.retry} isFocused />
      )}
    </section>
  );
}
