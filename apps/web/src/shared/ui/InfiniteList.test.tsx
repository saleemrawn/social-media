import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import type { PaginatedList } from '@/shared/hooks/usePaginatedList';
import { intersectAll } from '@/test/intersectionObserver';
import { InfiniteList } from './InfiniteList';

interface Item {
  id: string;
  text: string;
}

const MESSAGES = {
  loading: 'Loading things',
  loadingMore: 'Loading more things',
  error: "Couldn't load things.",
  loadMoreError: "Couldn't load more things.",
};

function aList(overrides: Partial<PaginatedList<Item>> = {}): PaginatedList<Item> {
  return {
    items: [],
    status: 'ready',
    error: null,
    isLoadingMore: false,
    hasLoadMoreFailed: false,
    hasMore: false,
    loadMore: vi.fn(),
    retry: vi.fn(),
    reload: vi.fn(),
    prepend: vi.fn(),
    ...overrides,
  };
}

function renderList(list: PaginatedList<Item>) {
  render(
    <InfiniteList
      list={list}
      label="Things"
      renderItem={(item) => <p>{item.text}</p>}
      empty={<p>Nothing here</p>}
      messages={MESSAGES}
    />,
  );
  return screen.getByRole('region', { name: 'Things' });
}

describe('InfiniteList', () => {
  test('renders each item in a list', () => {
    const region = renderList(
      aList({
        items: [
          { id: 'a', text: 'Alpha' },
          { id: 'b', text: 'Beta' },
        ],
      }),
    );

    const items = within(region).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Alpha', 'Beta']);
    expect(region).toHaveAttribute('aria-busy', 'false');
  });

  test('shows the empty state once a page with no items has loaded', () => {
    const region = renderList(aList());

    expect(within(region).getByText('Nothing here')).toBeInTheDocument();
    expect(within(region).queryByRole('list')).not.toBeInTheDocument();
  });

  test('shows a spinner while the first page loads', () => {
    const region = renderList(aList({ status: 'loading' }));

    expect(within(region).getByRole('status')).toHaveTextContent('Loading things');
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(within(region).queryByText('Nothing here')).not.toBeInTheDocument();
  });

  test('offers a retry when the first page fails', async () => {
    const list = aList({ status: 'error' });
    const region = renderList(list);

    expect(within(region).getByText(MESSAGES.error)).toBeInTheDocument();
    await userEvent.click(within(region).getByRole('button', { name: 'Try again' }));

    expect(list.retry).toHaveBeenCalledOnce();
  });

  test('loads more when the end of the list comes into view', () => {
    const list = aList({ items: [{ id: 'a', text: 'Alpha' }], hasMore: true });
    renderList(list);

    intersectAll();

    expect(list.loadMore).toHaveBeenCalledOnce();
  });

  test('keeps the list and offers a retry when a later page fails', async () => {
    const list = aList({ items: [{ id: 'a', text: 'Alpha' }], hasLoadMoreFailed: true });
    const region = renderList(list);

    expect(within(region).getByText('Alpha')).toBeInTheDocument();
    expect(within(region).getByText(MESSAGES.loadMoreError)).toBeInTheDocument();
    await userEvent.click(within(region).getByRole('button', { name: 'Try again' }));

    expect(list.retry).toHaveBeenCalledOnce();
  });

  test('shows a spinner below the list while a later page loads', () => {
    const region = renderList(aList({ items: [{ id: 'a', text: 'Alpha' }], isLoadingMore: true }));

    expect(within(region).getByRole('status')).toHaveTextContent('Loading more things');
    expect(region).toHaveAttribute('aria-busy', 'true');
  });
});
