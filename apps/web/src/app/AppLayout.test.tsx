import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import { serverConnect, serverPush } from '@/test/fakeSocket';
import { aCurrentUser } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { apiError, server } from '@/test/server';
import { navItems } from './navItems';

const ALICE = aCurrentUser({ username: 'alice', displayName: 'Alice Liddell' });

async function renderSignedIn(path: string) {
  const result = renderRoute(path, { signedInAs: ALICE });
  await screen.findByRole('navigation', { name: 'Main' });
  return result;
}

describe('AppLayout', () => {
  test('renders every main nav link, Profile included, inside one navigation landmark', async () => {
    await renderSignedIn('/');

    const nav = screen.getByRole('navigation', { name: 'Main' });
    for (const { label, to } of navItems(ALICE.username)) {
      expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('href', to);
    }
    expect(within(nav).getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/alice');
  });

  test('marks only the current page as active', async () => {
    await renderSignedIn('/notifications');

    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  test('renders the route inside the main landmark', async () => {
    await renderSignedIn('/search');

    const main = screen.getByRole('main');
    expect(within(main).getByRole('heading', { name: 'Search' })).toBeInTheDocument();
  });

  test('navigates between pages from the nav', async () => {
    const { router } = await renderSignedIn('/');

    await userEvent.click(screen.getByRole('link', { name: 'Settings' }));

    expect(router.state.location.pathname).toBe('/settings');
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  });

  test('offers a skip link to the main content', async () => {
    await renderSignedIn('/');

    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });

  test('shows the signed-in user in the sidebar account block', async () => {
    await renderSignedIn('/');

    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByText('Alice Liddell')).toBeInTheDocument();
    expect(within(nav).getByText('@alice')).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });

  test('offers Log out in the mobile top bar too', async () => {
    await renderSignedIn('/');

    const header = screen.getByRole('banner');
    expect(within(header).getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });

  test('logging out ends the session and lands on the login page', async () => {
    let loggedOut = false;
    server.use(
      http.post('/api/auth/logout', () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { router } = await renderSignedIn('/search');

    await userEvent.click(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Log out' }),
    );

    expect(await screen.findByRole('heading', { name: 'Log in to Odin' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(loggedOut).toBe(true);
  });

  describe('unread badge', () => {
    function serveUnreadCount(count: number) {
      server.use(http.get('/api/notifications/unread-count', () => HttpResponse.json({ count })));
    }

    test('shows the unread count on the Notifications link', async () => {
      serveUnreadCount(3);
      await renderSignedIn('/');

      expect(
        await screen.findByRole('link', { name: 'Notifications, 3 unread' }),
      ).toHaveTextContent('3');
    });

    test('caps the visible count at 99+', async () => {
      serveUnreadCount(250);
      await renderSignedIn('/');

      expect(
        await screen.findByRole('link', { name: 'Notifications, 250 unread' }),
      ).toHaveTextContent('99+');
    });

    test('shows no badge when nothing is unread', async () => {
      await renderSignedIn('/');

      expect(await screen.findByRole('link', { name: 'Notifications' })).not.toHaveTextContent(
        /\d/,
      );
    });

    test('updates the count when the server pushes a new one', async () => {
      serveUnreadCount(3);
      await renderSignedIn('/');
      await screen.findByRole('link', { name: 'Notifications, 3 unread' });
      serverConnect();

      serverPush('notification:unread_count', { count: 5 });

      expect(
        await screen.findByRole('link', { name: 'Notifications, 5 unread' }),
      ).toHaveTextContent('5');
    });

    test('fetches the count again whenever the socket connects', async () => {
      await renderSignedIn('/');
      await screen.findByRole('link', { name: 'Notifications' });
      serveUnreadCount(4);

      serverConnect();

      expect(
        await screen.findByRole('link', { name: 'Notifications, 4 unread' }),
      ).toBeInTheDocument();
    });

    test('keeps a pushed count over a fetch that was already in flight', async () => {
      await renderSignedIn('/');
      await screen.findByRole('link', { name: 'Notifications' });
      let answer: (count: number) => void = () => {};
      let requests = 0;
      server.use(
        http.get('/api/notifications/unread-count', async () => {
          requests += 1;
          const count = await new Promise<number>((resolve) => {
            answer = resolve;
          });
          return HttpResponse.json({ count });
        }),
      );
      serverConnect();
      await waitFor(() => expect(requests).toBe(1));

      serverPush('notification:unread_count', { count: 2 });
      answer(7);

      expect(
        await screen.findByRole('link', { name: 'Notifications, 2 unread' }),
      ).toBeInTheDocument();
      await act(async () => {});
      expect(
        screen.queryByRole('link', { name: 'Notifications, 7 unread' }),
      ).not.toBeInTheDocument();
    });

    test('shows no badge, and no toast, when the count fails to load', async () => {
      let requests = 0;
      server.use(
        http.get('/api/notifications/unread-count', () => {
          requests += 1;
          return apiError(500, 'INTERNAL_ERROR', 'Count failed');
        }),
      );
      await renderSignedIn('/');

      await waitFor(() => expect(requests).toBe(1));
      expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
      expect(screen.queryByText('Count failed')).not.toBeInTheDocument();
    });
  });
});
