import { act, renderHook, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, test, vi } from 'vitest';
import type { Paginated } from '@odin/shared';
import { usePaginatedList } from './usePaginatedList';
import type { PageFetcher } from './usePaginatedList';

interface Item {
  id: string;
}

const item = (id: string): Item => ({ id });
const page = (ids: string[], nextCursor: string | null = null): Paginated<Item> => ({
  items: ids.map(item),
  nextCursor,
});

/** A fetcher whose pages the test resolves or rejects by hand, in call order. */
function manualFetcher() {
  const calls: {
    cursor: string | null;
    signal: AbortSignal;
    resolve: (value: Paginated<Item>) => void;
    reject: (error: unknown) => void;
  }[] = [];
  const fetchPage: PageFetcher<Item> = (cursor, signal) =>
    new Promise((resolve, reject) => {
      calls.push({ cursor, signal, resolve, reject });
    });
  return { fetchPage, calls };
}

async function settle(action: () => void) {
  await act(async () => {
    action();
    await Promise.resolve();
  });
}

describe('usePaginatedList', () => {
  test('loads the first page without a cursor', async () => {
    const fetchPage = vi.fn<PageFetcher<Item>>().mockResolvedValue(page(['a', 'b'], 'next'));
    const { result } = renderHook(() => usePaginatedList(fetchPage));

    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));

    expect(fetchPage).toHaveBeenCalledWith(null, expect.any(AbortSignal));
    expect(result.current.items).toEqual([item('a'), item('b')]);
    expect(result.current.hasMore).toBe(true);
  });

  test('has no more pages when the cursor is null', async () => {
    const fetchPage = vi.fn<PageFetcher<Item>>().mockResolvedValue(page(['a']));
    const { result } = renderHook(() => usePaginatedList(fetchPage));

    await waitFor(() => expect(result.current.status).toBe('ready'));

    expect(result.current.hasMore).toBe(false);
  });

  test('appends the next page with the cursor', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage));
    await settle(() => calls[0]!.resolve(page(['a'], 'c1')));

    act(() => result.current.loadMore());
    expect(result.current.isLoadingMore).toBe(true);
    await settle(() => calls[1]!.resolve(page(['b'], null)));

    expect(calls[1]!.cursor).toBe('c1');
    expect(result.current.items).toEqual([item('a'), item('b')]);
    expect(result.current.isLoadingMore).toBe(false);
    expect(result.current.hasMore).toBe(false);
  });

  test('sends one request while a page is loading', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage));
    await settle(() => calls[0]!.resolve(page(['a'], 'c1')));

    act(() => {
      result.current.loadMore();
      result.current.loadMore();
    });

    expect(calls).toHaveLength(2);
  });

  test('does nothing on loadMore before the first page or after the last', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage));

    act(() => result.current.loadMore());
    expect(calls).toHaveLength(1);

    await settle(() => calls[0]!.resolve(page(['a'])));
    act(() => result.current.loadMore());
    expect(calls).toHaveLength(1);
  });

  test('reports a failed first page and loads it again on retry', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage));

    await settle(() => calls[0]!.reject(new Error('offline')));
    expect(result.current.status).toBe('error');
    expect(result.current.hasMore).toBe(false);

    act(() => result.current.retry());
    expect(result.current.status).toBe('loading');
    await settle(() => calls[1]!.resolve(page(['a'])));

    expect(calls[1]!.cursor).toBeNull();
    expect(result.current.status).toBe('ready');
    expect(result.current.items).toEqual([item('a')]);
  });

  test("keeps the first page's error, and clears it on retry", async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage));
    const failure = new Error('forbidden');

    expect(result.current.error).toBeNull();
    await settle(() => calls[0]!.reject(failure));
    expect(result.current.error).toBe(failure);

    act(() => result.current.retry());
    expect(result.current.error).toBeNull();
  });

  test('keeps the items when a later page fails, and retries that page', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage));
    await settle(() => calls[0]!.resolve(page(['a'], 'c1')));

    act(() => result.current.loadMore());
    await settle(() => calls[1]!.reject(new Error('offline')));
    expect(result.current.hasLoadMoreFailed).toBe(true);
    expect(result.current.isLoadingMore).toBe(false);
    expect(result.current.items).toEqual([item('a')]);

    act(() => result.current.retry());
    expect(result.current.hasLoadMoreFailed).toBe(false);
    await settle(() => calls[2]!.resolve(page(['b'])));

    expect(calls[2]!.cursor).toBe('c1');
    expect(result.current.items).toEqual([item('a'), item('b')]);
  });

  test('does nothing on retry when nothing failed', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage));
    await settle(() => calls[0]!.resolve(page(['a'], 'c1')));

    act(() => result.current.retry());

    expect(calls).toHaveLength(1);
  });

  test('reloads from the first page, replacing the items', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage));
    await settle(() => calls[0]!.resolve(page(['a', 'b'], 'c1')));

    act(() => result.current.reload());
    expect(result.current.status).toBe('loading');
    expect(result.current.items).toEqual([]);
    await settle(() => calls[1]!.resolve(page(['new', 'a'], null)));

    expect(calls[1]!.cursor).toBeNull();
    expect(result.current.items).toEqual([item('new'), item('a')]);
    expect(result.current.hasMore).toBe(false);
  });

  test('drops a later page still loading when it reloads', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage));
    await settle(() => calls[0]!.resolve(page(['a'], 'c1')));
    act(() => result.current.loadMore());

    act(() => result.current.reload());
    await settle(() => calls[1]!.resolve(page(['stale'], null)));
    await settle(() => calls[2]!.resolve(page(['fresh'], 'c2')));

    expect(calls[1]!.signal.aborted).toBe(true);
    expect(result.current.items).toEqual([item('fresh')]);
    expect(result.current.isLoadingMore).toBe(false);
    expect(result.current.hasMore).toBe(true);
  });

  test('prepends an item, replacing an older copy', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage));
    await settle(() => calls[0]!.resolve(page(['a', 'b'])));

    act(() => result.current.prepend(item('new')));
    act(() => result.current.prepend(item('b')));

    expect(result.current.items).toEqual([item('b'), item('new'), item('a')]);
  });

  describe('remove', () => {
    async function renderLoaded(ids: string[], nextCursor: string | null = null) {
      const { fetchPage, calls } = manualFetcher();
      const { result } = renderHook(() => usePaginatedList(fetchPage));
      await settle(() => calls[0]!.resolve(page(ids, nextCursor)));
      return { result, calls };
    }

    test('drops the item and names the one that took its place', async () => {
      const { result } = await renderLoaded(['a', 'b', 'c']);
      expect(result.current.removal).toBeNull();

      act(() => result.current.remove('b'));

      expect(result.current.items).toEqual([item('a'), item('c')]);
      expect(result.current.removal).toEqual({ neighbourId: 'c' });
    });

    test('names the new last item when the last one goes, and nothing once it is empty', async () => {
      const { result } = await renderLoaded(['a', 'b']);

      act(() => result.current.remove('b'));
      expect(result.current.removal).toEqual({ neighbourId: 'a' });
      act(() => result.current.remove('a'));

      expect(result.current.items).toEqual([]);
      expect(result.current.removal).toEqual({ neighbourId: null });
    });

    test('ignores an item it does not have', async () => {
      const { result } = await renderLoaded(['a']);

      act(() => result.current.remove('z'));

      expect(result.current.items).toEqual([item('a')]);
      expect(result.current.removal).toBeNull();
    });

    test('still loads the next page afterwards', async () => {
      const { result, calls } = await renderLoaded(['a'], 'c1');

      act(() => result.current.remove('a'));
      act(() => result.current.loadMore());
      await settle(() => calls[1]!.resolve(page(['b'])));

      expect(calls[1]!.cursor).toBe('c1');
      expect(result.current.items).toEqual([item('b')]);
    });
  });

  test('never lists an item twice when a page repeats one already shown', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage));

    act(() => result.current.prepend(item('a')));
    await settle(() => calls[0]!.resolve(page(['a', 'b'], 'c1')));
    act(() => result.current.loadMore());
    await settle(() => calls[1]!.resolve(page(['b', 'c'])));

    expect(result.current.items).toEqual([item('a'), item('b'), item('c')]);
  });

  test('aborts requests in flight on unmount and ignores their outcome', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result, unmount } = renderHook(() => usePaginatedList(fetchPage));
    await settle(() => calls[0]!.resolve(page(['a'], 'c1')));
    act(() => result.current.loadMore());

    unmount();

    expect(calls[1]!.signal.aborted).toBe(true);
    await settle(() => calls[1]!.reject(new DOMException('Aborted', 'AbortError')));
    expect(result.current.hasLoadMoreFailed).toBe(false);
  });

  test("ignores StrictMode's aborted first request even when it resolves", async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result } = renderHook(() => usePaginatedList(fetchPage), { wrapper: StrictMode });

    expect(calls).toHaveLength(2);
    expect(calls[0]!.signal.aborted).toBe(true);
    await settle(() => calls[0]!.resolve(page(['stale'], 'stale-cursor')));
    await settle(() => calls[1]!.resolve(page(['a'])));

    expect(result.current.items).toEqual([item('a')]);
    expect(result.current.hasMore).toBe(false);
  });

  test('aborts the first request and ignores its failure when unmounted early', async () => {
    const { fetchPage, calls } = manualFetcher();
    const { result, unmount } = renderHook(() => usePaginatedList(fetchPage));

    unmount();

    expect(calls[0]!.signal.aborted).toBe(true);
    await settle(() => calls[0]!.reject(new DOMException('Aborted', 'AbortError')));
    expect(result.current.status).toBe('loading');
  });
});
