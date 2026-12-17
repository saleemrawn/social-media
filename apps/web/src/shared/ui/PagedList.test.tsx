import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import type { PaginatedList } from '@/shared/hooks/usePaginatedList';
import { PagedList } from './PagedList';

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

const ALPHA: Item = { id: 'a', text: 'Alpha' };
const BETA: Item = { id: 'b', text: 'Beta' };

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
    remove: vi.fn(),
    removal: null,
    ...overrides,
  };
}

function listElement(list: PaginatedList<Item>) {
  return (
    <PagedList
      list={list}
      label="Things"
      renderItem={(item) => <p>{item.text}</p>}
      empty={<p>Nothing here</p>}
      messages={MESSAGES}
    />
  );
}

function renderList(list: PaginatedList<Item>) {
  const { rerender } = render(listElement(list));
  return {
    region: screen.getByRole('region', { name: 'Things' }),
    rerenderWith: (next: PaginatedList<Item>) => rerender(listElement(next)),
  };
}

describe('PagedList', () => {
  test('renders each item in a list', () => {
    const { region } = renderList(aList({ items: [ALPHA, BETA] }));

    const items = within(region).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Alpha', 'Beta']);
    expect(region).toHaveAttribute('aria-busy', 'false');
  });

  test('sets each item on its own card by default', () => {
    const { region } = renderList(aList({ items: [ALPHA, BETA] }));

    expect(within(region).getByRole('list')).not.toHaveClass('bg-surface');
    for (const item of within(region).getAllByRole('listitem')) {
      expect(item).toHaveClass('bg-surface');
    }
  });

  test('sets the whole list on one card with the grouped layout', () => {
    render(
      <PagedList
        list={aList({ items: [ALPHA, BETA] })}
        label="Things"
        layout="grouped"
        renderItem={(item) => <p>{item.text}</p>}
        empty={<p>Nothing here</p>}
        messages={MESSAGES}
      />,
    );

    expect(screen.getByRole('list')).toHaveClass('bg-surface');
    for (const item of screen.getAllByRole('listitem')) {
      expect(item).not.toHaveClass('bg-surface');
    }
  });

  test('shows the empty state once a page with no items has loaded', () => {
    const { region } = renderList(aList());

    expect(within(region).getByText('Nothing here')).toBeInTheDocument();
    expect(within(region).queryByRole('list')).not.toBeInTheDocument();
  });

  test('shows a spinner while the first page loads', () => {
    const { region } = renderList(aList({ status: 'loading' }));

    expect(within(region).getByRole('status')).toHaveTextContent('Loading things');
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(within(region).queryByText('Nothing here')).not.toBeInTheDocument();
  });

  test('offers a retry when the first page fails', async () => {
    const list = aList({ status: 'error' });
    const { region } = renderList(list);

    expect(within(region).getByText(MESSAGES.error)).toBeInTheDocument();
    await userEvent.click(within(region).getByRole('button', { name: 'Try again' }));

    expect(list.retry).toHaveBeenCalledOnce();
  });

  test('loads the next page only when View more is clicked', async () => {
    const list = aList({ items: [ALPHA], hasMore: true });
    const { region } = renderList(list);

    expect(list.loadMore).not.toHaveBeenCalled();
    await userEvent.click(within(region).getByRole('button', { name: 'View more' }));

    expect(list.loadMore).toHaveBeenCalledOnce();
  });

  test('offers no View more once there are no more pages', () => {
    const { region } = renderList(aList({ items: [ALPHA] }));

    expect(within(region).queryByRole('button', { name: 'View more' })).not.toBeInTheDocument();
  });

  test('keeps the button, busy and disabled, while a later page loads', () => {
    const { region } = renderList(aList({ items: [ALPHA], hasMore: true, isLoadingMore: true }));

    const button = within(region).getByRole('button', { name: 'Loading more things' });
    expect(button).toBeDisabled();
    expect(region).toHaveAttribute('aria-busy', 'true');
  });

  test('moves the focus to the first item of the batch it loads', async () => {
    const list = aList({ items: [ALPHA], hasMore: true });
    const { region, rerenderWith } = renderList(list);
    await userEvent.click(within(region).getByRole('button', { name: 'View more' }));

    rerenderWith(aList({ items: [ALPHA, BETA] }));

    expect(within(region).getByText('Beta').closest('li')).toHaveFocus();
  });

  test('keeps the focus target when an item is prepended meanwhile', async () => {
    const list = aList({ items: [ALPHA], hasMore: true });
    const { region, rerenderWith } = renderList(list);
    await userEvent.click(within(region).getByRole('button', { name: 'View more' }));

    rerenderWith(aList({ items: [{ id: 'new', text: 'New' }, ALPHA], hasMore: true }));
    expect(within(region).getByText('New').closest('li')).not.toHaveFocus();
    rerenderWith(aList({ items: [{ id: 'new', text: 'New' }, ALPHA, BETA] }));

    expect(within(region).getByText('Beta').closest('li')).toHaveFocus();
  });

  test('focuses a new batch only once, so a reload leaves the focus alone', async () => {
    const list = aList({ items: [ALPHA], hasMore: true });
    const { region, rerenderWith } = renderList(list);
    await userEvent.click(within(region).getByRole('button', { name: 'View more' }));
    rerenderWith(aList({ items: [ALPHA, BETA] }));
    (document.activeElement as HTMLElement).blur();

    rerenderWith(aList({ status: 'loading' }));
    rerenderWith(aList({ items: [ALPHA, BETA] }));

    expect(document.body).toHaveFocus();
  });

  test('moves the focus to the item that took the place of a removed one', () => {
    const { region, rerenderWith } = renderList(aList({ items: [ALPHA, BETA] }));

    rerenderWith(aList({ items: [BETA], removal: { neighbourId: 'b' } }));

    expect(within(region).getByText('Beta').closest('li')).toHaveFocus();
  });

  test('moves the focus to the region when the last item is removed', () => {
    const { region, rerenderWith } = renderList(aList({ items: [ALPHA] }));

    rerenderWith(aList({ items: [], removal: { neighbourId: null } }));

    expect(within(region).getByText('Nothing here')).toBeInTheDocument();
    expect(region).toHaveFocus();
  });

  test('takes the focus only once per removal', () => {
    const removal = { neighbourId: 'b' };
    const { rerenderWith } = renderList(aList({ items: [ALPHA, BETA] }));
    rerenderWith(aList({ items: [BETA], removal }));
    (document.activeElement as HTMLElement).blur();

    rerenderWith(aList({ items: [ALPHA, BETA], removal }));

    expect(document.body).toHaveFocus();
  });

  test('offers the next page rather than the empty state when every loaded item is removed', () => {
    const { region } = renderList(aList({ items: [], hasMore: true }));

    expect(within(region).queryByText('Nothing here')).not.toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'View more' })).toBeInTheDocument();
  });

  test('replaces View more with a focused retry when a later page fails', async () => {
    const list = aList({ items: [ALPHA], hasMore: true });
    const { region, rerenderWith } = renderList(list);
    await userEvent.click(within(region).getByRole('button', { name: 'View more' }));

    const failed = aList({ items: [ALPHA], hasMore: true, hasLoadMoreFailed: true });
    rerenderWith(failed);

    expect(within(region).getByText('Alpha')).toBeInTheDocument();
    expect(within(region).getByText(MESSAGES.loadMoreError)).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: 'View more' })).not.toBeInTheDocument();
    const retry = within(region).getByRole('button', { name: 'Try again' });
    expect(retry).toHaveFocus();
    await userEvent.click(retry);

    expect(failed.retry).toHaveBeenCalledOnce();
  });
});
