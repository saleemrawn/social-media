import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import type { UserSummary } from '@odin/shared';
import { USER_SEARCH_QUERY_MAX_LENGTH } from '@odin/shared';
import { aCurrentUser, aUserSummary } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const ALICE = aUserSummary({ id: 'alice-id', username: 'alice', displayName: 'Alice Liddell' });
const ALIX = aUserSummary({
  id: 'alix-id',
  username: 'alix',
  displayName: 'Alix Doe',
  isPrivate: true,
});

/** Longer than the debounce, so a search that should not happen has had its chance. */
const PAST_DEBOUNCE_MS = 400;

/** Answers every search with `items`, recording each query it was sent. */
function serveSearch(items: readonly UserSummary[] = [ALICE, ALIX]): string[] {
  const queries: string[] = [];
  server.use(
    http.get('/api/users/search', ({ request }) => {
      queries.push(new URL(request.url).searchParams.get('q') ?? '');
      return HttpResponse.json({ items });
    }),
  );
  return queries;
}

async function renderSearch(path = '/search') {
  const result = renderRoute(path, { signedInAs: aCurrentUser() });
  await screen.findByRole('heading', { level: 1, name: 'Search' });
  return result;
}

function searchBox(): HTMLElement {
  return screen.getByRole('searchbox', { name: 'Search people' });
}

function wait(ms: number): Promise<void> {
  return act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
}

describe('SearchPage', () => {
  test('prompts for a search and sends no request while the box is empty', async () => {
    await renderSearch();

    expect(screen.getByRole('search')).toContainElement(searchBox());
    expect(screen.getByRole('heading', { name: 'Find people' })).toBeInTheDocument();
    expect(searchBox()).toHaveAttribute('maxLength', String(USER_SEARCH_QUERY_MAX_LENGTH));
  });

  test('sends no request for whitespace only', async () => {
    await renderSearch();

    await userEvent.type(searchBox(), '   ');
    await wait(PAST_DEBOUNCE_MS);

    // An unhandled request would fail the test.
    expect(screen.getByRole('heading', { name: 'Find people' })).toBeInTheDocument();
  });

  test('lists the matching accounts, each linking to its profile', async () => {
    const queries = serveSearch();
    const { router } = await renderSearch();

    await userEvent.type(searchBox(), 'ali');

    const results = await screen.findByRole('region', { name: 'Search results' });
    expect(within(results).getByRole('link', { name: /Alice Liddell/ })).toHaveAttribute(
      'href',
      '/alice',
    );
    expect(within(results).getByRole('link', { name: /Alix Doe/ })).toHaveAttribute(
      'href',
      '/alix',
    );
    expect(within(results).getByRole('img', { name: 'Private account' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?q=ali');
    expect(queries).toEqual(['ali']);
  });

  test('waits for a pause in typing, then searches once', async () => {
    const queries = serveSearch();
    await renderSearch();

    await userEvent.type(searchBox(), 'alice');
    await screen.findByRole('region', { name: 'Search results' });
    await wait(PAST_DEBOUNCE_MS);

    expect(queries).toEqual(['alice']);
  });

  test('sends the trimmed query, encoded', async () => {
    const queries = serveSearch();
    const { router } = await renderSearch();

    await userEvent.type(searchBox(), '  a b&c  ');
    await screen.findByRole('region', { name: 'Search results' });

    expect(queries).toEqual(['a b&c']);
    expect(router.state.location.search).toBe('?q=a+b%26c');
  });

  test('searches at once on Enter', async () => {
    const queries = serveSearch();
    await renderSearch();

    await userEvent.type(searchBox(), 'ali{Enter}');

    // Before the debounce would have run.
    await screen.findByRole('region', { name: 'Search results' }, { timeout: 200 });
    expect(queries).toEqual(['ali']);
  });

  test('restores a search from the URL, as when coming back from a profile', async () => {
    const queries = serveSearch();
    await renderSearch('/search?q=ali');

    expect(searchBox()).toHaveValue('ali');
    expect(await screen.findByRole('link', { name: /Alice Liddell/ })).toBeInTheDocument();
    expect(queries).toEqual(['ali']);
  });

  test('cuts a query in the URL down to the length the API accepts', async () => {
    const queries = serveSearch();
    const long = 'a'.repeat(USER_SEARCH_QUERY_MAX_LENGTH + 5);
    await renderSearch(`/search?q=${long}`);

    await screen.findByRole('region', { name: 'Search results' });
    expect(queries).toEqual(['a'.repeat(USER_SEARCH_QUERY_MAX_LENGTH)]);
  });

  test('says when no account matches', async () => {
    serveSearch([]);
    await renderSearch('/search?q=zzz');

    expect(await screen.findByRole('heading', { name: 'No accounts found' })).toBeInTheDocument();
    expect(screen.getByText(/starts with “zzz”/)).toBeInTheDocument();
  });

  test('offers to try again when the search fails', async () => {
    serveSearch();
    server.use(
      http.get('/api/users/search', () => apiError(500, 'INTERNAL_ERROR', 'Boom'), {
        once: true,
      }),
    );
    await renderSearch('/search?q=ali');

    expect(await screen.findByText("Couldn't search right now.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('link', { name: /Alice Liddell/ })).toBeInTheDocument();
  });

  test('clearing the box goes back to the prompt', async () => {
    serveSearch();
    const { router } = await renderSearch('/search?q=ali');
    await screen.findByRole('region', { name: 'Search results' });

    await userEvent.clear(searchBox());

    expect(await screen.findByRole('heading', { name: 'Find people' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
  });

  test('the Search nav item starts a new search, dropping a pending one', async () => {
    const queries = serveSearch();
    const { router } = await renderSearch('/search?q=ali');
    await screen.findByRole('region', { name: 'Search results' });

    await userEvent.type(searchBox(), 'ce');
    await userEvent.click(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', {
        name: 'Search',
      }),
    );
    await wait(PAST_DEBOUNCE_MS);

    expect(searchBox()).toHaveValue('');
    expect(screen.getByRole('heading', { name: 'Find people' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(queries).toEqual(['ali']);
  });

  test('leaving the page drops a pending search', async () => {
    const queries = serveSearch();
    const { router } = await renderSearch();

    await userEvent.type(searchBox(), 'ali');
    await act(() => router.navigate('/'));
    await wait(PAST_DEBOUNCE_MS);

    expect(router.state.location.pathname).toBe('/');
    expect(queries).toEqual([]);
  });

  test('replaces the history entry rather than adding one per search', async () => {
    serveSearch();
    const { router } = await renderSearch();

    await userEvent.type(searchBox(), 'ali');
    await waitFor(() => expect(router.state.location.search).toBe('?q=ali'));

    expect(router.state.historyAction).toBe('REPLACE');
  });
});
