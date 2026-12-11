import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import type { Paginated, UserSummary } from '@odin/shared';
import { aCurrentUser, aUserSummary } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const CAROL = aUserSummary({ id: 'carol-id', username: 'carol', displayName: 'Carol Danvers' });
const DAVE = aUserSummary({ id: 'dave-id', username: 'dave', displayName: 'Dave Lister' });

const page = (items: UserSummary[]): Paginated<UserSummary> => ({ items, nextCursor: null });

/** Serves the requests, an empty notification list and the unread count, counting its fetches. */
function serveRequests(items: UserSummary[]) {
  const unreadCountFetches = { count: 0 };
  server.use(
    http.get('/api/notifications', () => HttpResponse.json(page([]))),
    http.get('/api/notifications/unread-count', () => {
      unreadCountFetches.count += 1;
      return HttpResponse.json({ count: 0 });
    }),
    http.get('/api/me/follow-requests', () => HttpResponse.json(page(items))),
  );
  return unreadCountFetches;
}

/** Opens the notifications page on its Follow requests tab. */
async function renderRequests() {
  renderRoute('/notifications', { signedInAs: aCurrentUser() });
  await userEvent.click(await screen.findByRole('tab', { name: 'Follow requests' }));
  return screen.findByRole('region', { name: 'Follow requests' });
}

describe('FollowRequestList', () => {
  test('lists each requester, linked to their profile, with Accept and Reject', async () => {
    serveRequests([CAROL, DAVE]);
    const list = await renderRequests();

    expect(await within(list).findByRole('link', { name: /Carol Danvers/ })).toHaveAttribute(
      'href',
      '/carol',
    );
    expect(within(list).getByRole('button', { name: 'Accept @carol' })).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: 'Reject @carol' })).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: 'Accept @dave' })).toBeInTheDocument();
  });

  test('accepts a request and says so in place of the buttons', async () => {
    const fetches = serveRequests([CAROL]);
    let accepted: unknown = null;
    server.use(
      http.post('/api/me/follow-requests/:userId/accept', ({ params }) => {
        accepted = params.userId;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const list = await renderRequests();
    const fetchesBefore = fetches.count;

    await userEvent.click(await within(list).findByRole('button', { name: 'Accept @carol' }));

    expect(await within(list).findByRole('status')).toHaveTextContent('Accepted');
    expect(within(list).getByRole('status')).toHaveFocus();
    expect(accepted).toBe('carol-id');
    expect(within(list).queryByRole('button', { name: 'Reject @carol' })).toBeNull();
    await waitFor(() => expect(fetches.count).toBeGreaterThan(fetchesBefore));
  });

  test('rejects a request and says so in place of the buttons', async () => {
    serveRequests([CAROL]);
    let rejected: unknown = null;
    server.use(
      http.delete('/api/me/follow-requests/:userId', ({ params }) => {
        rejected = params.userId;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const list = await renderRequests();

    await userEvent.click(await within(list).findByRole('button', { name: 'Reject @carol' }));

    expect(await within(list).findByRole('status')).toHaveTextContent('Removed');
    expect(rejected).toBe('carol-id');
  });

  test('says a request is no longer pending when it was withdrawn meanwhile', async () => {
    serveRequests([CAROL]);
    server.use(
      http.post('/api/me/follow-requests/:userId/accept', () =>
        apiError(404, 'NOT_FOUND', 'No pending request'),
      ),
    );
    const list = await renderRequests();

    await userEvent.click(await within(list).findByRole('button', { name: 'Accept @carol' }));

    expect(await within(list).findByRole('status')).toHaveTextContent('No longer pending');
    expect(screen.queryByText('No pending request')).not.toBeInTheDocument();
  });

  test('keeps the buttons and shows a toast when the request fails', async () => {
    serveRequests([CAROL]);
    server.use(
      http.delete('/api/me/follow-requests/:userId', () =>
        apiError(500, 'INTERNAL_ERROR', 'Something broke'),
      ),
    );
    const list = await renderRequests();

    await userEvent.click(await within(list).findByRole('button', { name: 'Reject @carol' }));

    expect(await screen.findByText('Something broke')).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: 'Reject @carol' })).toBeEnabled();
    expect(within(list).getByRole('button', { name: 'Accept @carol' })).toBeEnabled();
  });

  test('says when there are no pending requests', async () => {
    serveRequests([]);
    const list = await renderRequests();

    expect(
      await within(list).findByRole('heading', { name: 'No pending requests' }),
    ).toBeInTheDocument();
  });
});
