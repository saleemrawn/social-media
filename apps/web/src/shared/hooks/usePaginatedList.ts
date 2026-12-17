import { useEffect, useRef, useState } from 'react';
import type { Paginated } from '@odin/shared';

/** Fetches one page: the first when `cursor` is null. Must be stable (e.g. module-level). */
export type PageFetcher<T> = (cursor: string | null, signal: AbortSignal) => Promise<Paginated<T>>;

export type ListStatus = 'loading' | 'ready' | 'error';

/** What `usePaginatedList` returns, e.g. for a component that renders the list. */
export type PaginatedList<T extends { id: string }> = ReturnType<typeof usePaginatedList<T>>;

/** An item just removed: where the list closed up. A new object for each removal. */
export interface ListRemoval {
  /** The item that took its place, or the new last one; null once the list is empty. */
  neighbourId: string | null;
}

interface ListState<T> {
  items: readonly T[];
  nextCursor: string | null;
  /** The first page: `error` leaves nothing to page from, so only `retry` helps. */
  status: ListStatus;
  /** Why the first page failed, e.g. to tell a 403 apart; null unless `status` is `error`. */
  error: unknown;
  isLoadingMore: boolean;
  hasLoadMoreFailed: boolean;
  /** The latest `remove`, so the list can move the focus off the item that went. */
  removal: ListRemoval | null;
}

const INITIAL_STATE: ListState<never> = {
  items: [],
  nextCursor: null,
  status: 'loading',
  error: null,
  isLoadingMore: false,
  hasLoadMoreFailed: false,
  removal: null,
};

/** `current` followed by the items of `next` it doesn't already have. */
function appendUnique<T extends { id: string }>(current: readonly T[], next: readonly T[]) {
  const seen = new Set(current.map((item) => item.id));
  return [...current, ...next.filter((item) => !seen.has(item.id))];
}

function withoutItem<T extends { id: string }>(state: ListState<T>, id: string): ListState<T> {
  const index = state.items.findIndex((item) => item.id === id);
  if (index === -1) return state;
  const items = state.items.filter((item) => item.id !== id);
  const neighbour = items[index] ?? items.at(-1);
  return { ...state, items, removal: { neighbourId: neighbour?.id ?? null } };
}

/**
 * A cursor-paginated list (spec section 11): loads the first page on mount, then appends the
 * next page on `loadMore` (`PagedList`'s View more button). Requests in flight are aborted on
 * unmount, so StrictMode's double mount and leaving the page are both safe. Items are unique
 * by id: `prepend` (a post just published) moves an existing copy to the top, and a later
 * page never adds one twice. `remove` drops one (a post just deleted). `reload` starts over from the first page.
 */
export function usePaginatedList<T extends { id: string }>(fetchPage: PageFetcher<T>) {
  const [state, setState] = useState<ListState<T>>(INITIAL_STATE);
  const [firstPageAttempt, setFirstPageAttempt] = useState(0);
  const isLoadingMoreRef = useRef(false);
  const loadMoreController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // A response can still arrive after its request was aborted (e.g. StrictMode's first
    // mount), so every outcome checks the signal before touching state.
    fetchPage(null, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setState((current) => ({
          ...current,
          items: appendUnique(current.items, page.items),
          nextCursor: page.nextCursor,
          status: 'ready',
        }));
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState((current) => ({ ...current, status: 'error', error }));
        }
      },
    );
    return () => controller.abort();
  }, [fetchPage, firstPageAttempt]);

  useEffect(() => () => loadMoreController.current?.abort(), []);

  function loadMore(): void {
    const { status, nextCursor } = state;
    if (status !== 'ready' || nextCursor === null || isLoadingMoreRef.current) return;
    isLoadingMoreRef.current = true;
    const controller = new AbortController();
    loadMoreController.current = controller;
    setState((current) => ({ ...current, isLoadingMore: true, hasLoadMoreFailed: false }));

    fetchPage(nextCursor, controller.signal)
      .then(
        (page) => {
          if (controller.signal.aborted) return;
          setState((current) => ({
            ...current,
            items: appendUnique(current.items, page.items),
            nextCursor: page.nextCursor,
            isLoadingMore: false,
          }));
        },
        () => {
          if (controller.signal.aborted) return;
          setState((current) => ({ ...current, isLoadingMore: false, hasLoadMoreFailed: true }));
        },
      )
      .finally(() => {
        // A reload may have started a newer request meanwhile; leave its flag alone.
        if (loadMoreController.current === controller) isLoadingMoreRef.current = false;
      });
  }

  /** Requests whichever page failed again: the first one, or the next one. */
  function retry(): void {
    if (state.status === 'error') {
      setState((current) => ({ ...current, status: 'loading', error: null }));
      setFirstPageAttempt((attempt) => attempt + 1);
    } else if (state.hasLoadMoreFailed) {
      loadMore();
    }
  }

  /** Drops what is loaded, a later page in flight included, and loads the first page again. */
  function reload(): void {
    loadMoreController.current?.abort();
    isLoadingMoreRef.current = false;
    setState(INITIAL_STATE);
    setFirstPageAttempt((attempt) => attempt + 1);
  }

  function prepend(item: T): void {
    setState((current) => ({
      ...current,
      items: [item, ...current.items.filter(({ id }) => id !== item.id)],
    }));
  }

  function remove(id: string): void {
    setState((current) => withoutItem(current, id));
  }

  return {
    items: state.items,
    status: state.status,
    error: state.error,
    isLoadingMore: state.isLoadingMore,
    hasLoadMoreFailed: state.hasLoadMoreFailed,
    hasMore: state.status === 'ready' && state.nextCursor !== null,
    loadMore,
    retry,
    reload,
    prepend,
    remove,
    removal: state.removal,
  };
}
