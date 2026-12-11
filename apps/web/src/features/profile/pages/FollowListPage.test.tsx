import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import type { Paginated, UserSummary } from '@odin/shared';
import { aCurrentUser, aUserSummary } from '@/test/fixtures';
import { intersectAll } from '@/test/intersectionObserver';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const CAROL = aUserSummary({ id: 'carol-id', username: 'carol', displayName: 'Carol Danvers' });
const DAVE = aUserSummary({ id: 'dave-id', username: 'dave', displayName: 'Dave Lister' });

/** Answers `GET /users/bob/{kind}` with `pages[cursor ?? '']`, failing for anything else. */
function serveList(kind: 'followers' | 'following', pages: Record<string, Paginated<UserSummary>>) {
  server.use(
    http.get(`/api/users/bob/${kind}`, ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor') ?? '';
      const page = pages[cursor];
      return page ? HttpResponse.json(page) : apiError(500, 'INTERNAL_ERROR', 'No such page');
    }),
  );
}

async function renderList(path: string) {
  const result = renderRoute(path, { signedInAs: aCurrentUser() });
  await screen.findByRole('heading', { level: 1 });
  return result;
}

describe('FollowListPage', () => {
  test("lists a user's followers, each linking to their profile", async () => {
    serveList('followers', { '': { items: [CAROL, DAVE], nextCursor: null } });
    await renderList('/bob/followers');

    expect(screen.getByRole('heading', { level: 1, name: 'Followers' })).toBeInTheDocument();
    expect(screen.getByText('@bob')).toBeInTheDocument();
    const list = await screen.findByRole('region', { name: 'Followers' });
    expect(await within(list).findByRole('link', { name: /Carol Danvers/ })).toHaveAttribute(
      'href',
      '/carol',
    );
    expect(within(list).getByRole('link', { name: /Dave Lister/ })).toHaveAttribute(
      'href',
      '/dave',
    );
  });

  test('lists whom a user follows', async () => {
    serveList('following', { '': { items: [CAROL], nextCursor: null } });
    await renderList('/bob/following');

    expect(screen.getByRole('heading', { level: 1, name: 'Following' })).toBeInTheDocument();
    const list = await screen.findByRole('region', { name: 'Following' });
    expect(await within(list).findByText('Carol Danvers')).toBeInTheDocument();
  });

  test('links between the two lists, marking the current one', async () => {
    serveList('followers', { '': { items: [], nextCursor: null } });
    serveList('following', { '': { items: [CAROL], nextCursor: null } });
    await renderList('/bob/followers');
    const nav = screen.getByRole('navigation', { name: 'Follow lists' });

    expect(within(nav).getByRole('link', { name: 'Followers' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await userEvent.click(within(nav).getByRole('link', { name: 'Following' }));

    expect(await screen.findByText('Carol Danvers')).toBeInTheDocument();
  });

  test.each([
    ['followers', 'No followers yet'],
    ['following', 'Not following anyone yet'],
  ] as const)('says when the %s list is empty', async (kind, title) => {
    serveList(kind, { '': { items: [], nextCursor: null } });
    await renderList(`/bob/${kind}`);

    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
  });

  test('loads the next page as the end of the list comes into view', async () => {
    serveList('followers', {
      '': { items: [CAROL], nextCursor: 'c1' },
      c1: { items: [DAVE], nextCursor: null },
    });
    await renderList('/bob/followers');
    await screen.findByText('Carol Danvers');

    intersectAll();

    expect(await screen.findByText('Dave Lister')).toBeInTheDocument();
  });

  test('says the lists are protected for a private account the viewer does not follow', async () => {
    server.use(
      http.get('/api/users/bob/followers', () => apiError(403, 'FORBIDDEN', 'Private account')),
    );
    await renderList('/bob/followers');

    expect(
      await screen.findByRole('heading', { name: 'These lists are protected' }),
    ).toBeInTheDocument();
  });

  test.each([
    [404, 'NOT_FOUND'],
    [400, 'VALIDATION_ERROR'],
  ] as const)('says the account is unavailable for a %s', async (status, code) => {
    server.use(http.get('/api/users/bob/followers', () => apiError(status, code, 'Nope')));
    await renderList('/bob/followers');

    expect(
      await screen.findByRole('heading', { name: 'This account is unavailable' }),
    ).toBeInTheDocument();
  });

  test('offers to try again after any other failure', async () => {
    server.use(
      http.get('/api/users/bob/followers', () => apiError(500, 'INTERNAL_ERROR', 'Broken'), {
        once: true,
      }),
    );
    await renderList('/bob/followers');
    const tryAgain = await screen.findByRole('button', { name: 'Try again' });
    serveList('followers', { '': { items: [CAROL], nextCursor: null } });

    await userEvent.click(tryAgain);

    expect(await screen.findByText('Carol Danvers')).toBeInTheDocument();
  });
});
