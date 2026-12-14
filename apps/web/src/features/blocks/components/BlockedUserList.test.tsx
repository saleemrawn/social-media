import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import type { Paginated, UserSummary } from '@odin/shared';
import { aCurrentUser, aMe, aUserSummary } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';

const BOB = aUserSummary();
const DAVE = aUserSummary({ id: 'dave-id', username: 'dave', displayName: 'Dave Lister' });

const page = (items: UserSummary[]): Paginated<UserSummary> => ({ items, nextCursor: null });

function serveBlocks(items: UserSummary[]): void {
  server.use(http.get('/api/me/blocks', () => HttpResponse.json(page(items))));
}

/** Opens Settings on its Privacy tab and returns the blocked accounts list. */
async function renderBlockedList() {
  // Settings opens on Profile, which loads `GET /me`.
  server.use(http.get('/api/me', () => HttpResponse.json(aMe())));
  renderRoute('/settings', { signedInAs: aCurrentUser() });
  await userEvent.click(await screen.findByRole('tab', { name: 'Privacy' }));
  return screen.findByRole('region', { name: 'Blocked accounts' });
}

describe('BlockedUserList', () => {
  test('lists each blocked account, linked to its profile, with Unblock', async () => {
    serveBlocks([BOB, DAVE]);
    const list = await renderBlockedList();

    expect(await within(list).findByRole('link', { name: /Bob Builder/ })).toHaveAttribute(
      'href',
      '/bob',
    );
    expect(within(list).getByRole('button', { name: 'Unblock @bob' })).toBeEnabled();
    expect(within(list).getByRole('button', { name: 'Unblock @dave' })).toBeEnabled();
  });

  test('unblocks an account and says so in place of the button', async () => {
    serveBlocks([BOB, DAVE]);
    let unblocked: unknown = null;
    server.use(
      http.delete('/api/users/:username/block', ({ params }) => {
        unblocked = params.username;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const list = await renderBlockedList();

    await userEvent.click(await within(list).findByRole('button', { name: 'Unblock @bob' }));

    expect(await within(list).findByRole('status')).toHaveTextContent('Unblocked');
    expect(within(list).getByRole('status')).toHaveFocus();
    expect(unblocked).toBe('bob');
    expect(within(list).queryByRole('button', { name: 'Unblock @bob' })).toBeNull();
    expect(within(list).getByRole('button', { name: 'Unblock @dave' })).toBeEnabled();
  });

  test('keeps the button and shows a toast when unblocking fails', async () => {
    serveBlocks([BOB]);
    server.use(
      http.delete('/api/users/:username/block', () =>
        apiError(500, 'INTERNAL_ERROR', 'Something broke'),
      ),
    );
    const list = await renderBlockedList();

    await userEvent.click(await within(list).findByRole('button', { name: 'Unblock @bob' }));

    expect(await screen.findByText('Something broke')).toBeInTheDocument();
    expect(within(list).getByRole('button', { name: 'Unblock @bob' })).toBeEnabled();
    expect(within(list).queryByRole('status')).toBeNull();
  });

  test('says when no account is blocked', async () => {
    serveBlocks([]);
    const list = await renderBlockedList();

    expect(
      await within(list).findByRole('heading', { name: 'No blocked accounts' }),
    ).toBeInTheDocument();
  });

  test('offers Try again when the list fails to load, and then shows it', async () => {
    serveBlocks([BOB]);
    server.use(
      http.get('/api/me/blocks', () => apiError(500, 'INTERNAL_ERROR', 'Something broke'), {
        once: true,
      }),
    );
    const list = await renderBlockedList();

    await userEvent.click(await within(list).findByRole('button', { name: 'Try again' }));

    expect(await within(list).findByRole('button', { name: 'Unblock @bob' })).toBeEnabled();
  });
});
