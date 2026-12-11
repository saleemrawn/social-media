import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import { aCurrentUser, aPost, aProfile } from '@/test/fixtures';
import { renderRoute } from '@/test/renderRoute';
import { server } from '@/test/server';

describe('routes', () => {
  test.each([
    ['/', 'Home'],
    ['/search', 'Search'],
    ['/notifications', 'Notifications'],
    ['/settings', 'Settings'],
  ])('renders %s as the %s page when signed in', async (path, title) => {
    renderRoute(path, { signedInAs: aCurrentUser() });

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });

  test.each([
    ['/login', 'Log in to Odin'],
    ['/register', 'Create your account'],
    ['/reactivate', 'Reactivate your account'],
    ['/forgot-password', 'Forgot your password?'],
    ['/reset-password', 'Choose a new password'],
  ])('renders %s for a signed-out visitor', async (path, title) => {
    const { router } = renderRoute(path);

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(path);
  });

  test.each([
    ['a signed-out visitor', undefined],
    ['a signed-in user', aCurrentUser()],
  ])('renders /verify-email for %s without redirecting', async (_label, signedInAs) => {
    const { router } = renderRoute('/verify-email', { signedInAs });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Verify your email' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/verify-email');
  });

  test('shows a loading state while the session is restored', () => {
    renderRoute('/', { signedInAs: aCurrentUser() });

    expect(screen.getByRole('status')).toHaveTextContent('Loading');
  });

  test.each(['/', '/settings', '/nope'])(
    'sends a signed-out visitor from %s to /login',
    async (path) => {
      const { router } = renderRoute(path);

      expect(await screen.findByRole('heading', { name: 'Log in to Odin' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/login');
      expect(router.state.location.state).toEqual({ from: path });
    },
  );

  test.each([
    ['a missing from', null],
    ['an absolute URL', { from: 'https://evil.example' }],
    ['a protocol-relative URL', { from: '//evil.example' }],
  ])('sends a signed-in user on an auth page home given %s', async (_label, state) => {
    const { router } = renderRoute({ pathname: '/login', state }, { signedInAs: aCurrentUser() });

    await screen.findByRole('heading', { level: 1, name: 'Home' });
    expect(router.state.location.pathname).toBe('/');
  });

  test('renders /post/:id as the thread view of that post', async () => {
    server.use(
      http.get('/api/posts/p1', () =>
        HttpResponse.json({ post: aPost({ id: 'p1', content: 'Threaded' }), ancestors: [] }),
      ),
      http.get('/api/posts/p1/replies', () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    renderRoute('/post/p1', { signedInAs: aCurrentUser() });

    expect(await screen.findByRole('heading', { level: 1, name: 'Post' })).toBeInTheDocument();
    expect(await screen.findByText('Threaded')).toBeInTheDocument();
  });

  test("renders /:username as that user's profile", async () => {
    server.use(
      http.get('/api/users/bob', () => HttpResponse.json(aProfile())),
      http.get('/api/users/bob/posts', () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    renderRoute('/bob', { signedInAs: aCurrentUser() });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bob Builder' }),
    ).toBeInTheDocument();
  });

  test.each([
    ['/bob/followers', 'Followers'],
    ['/bob/following', 'Following'],
  ])('renders %s as the %s list', async (path, title) => {
    server.use(http.get(`/api${path}`, () => HttpResponse.json({ items: [], nextCursor: null })));
    renderRoute(path, { signedInAs: aCurrentUser() });

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });

  test('renders a not-found page with a way home for unknown paths', async () => {
    const { router } = renderRoute('/nope/really', { signedInAs: aCurrentUser() });

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Go home' }));
    expect(router.state.location.pathname).toBe('/');
  });
});
