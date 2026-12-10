import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import { renderRoute } from '@/test/renderRoute';

describe('routes', () => {
  test.each([
    ['/', 'Home'],
    ['/search', 'Search'],
    ['/notifications', 'Notifications'],
    ['/settings', 'Settings'],
  ])('renders %s as the %s page', (path, title) => {
    renderRoute(path);

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });

  test('renders a not-found page with a way home for unknown paths', async () => {
    const { router } = renderRoute('/nope/really');

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Go home' }));
    expect(router.state.location.pathname).toBe('/');
  });
});
