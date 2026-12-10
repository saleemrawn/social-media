import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import { renderRoute } from '@/test/renderRoute';
import { NAV_ITEMS } from './navItems';

describe('AppLayout', () => {
  test('renders every main nav link inside one navigation landmark', () => {
    renderRoute('/');

    const nav = screen.getByRole('navigation', { name: 'Main' });
    for (const { label, to } of NAV_ITEMS) {
      expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('href', to);
    }
  });

  test('marks only the current page as active', () => {
    renderRoute('/notifications');

    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  test('renders the route inside the main landmark', () => {
    renderRoute('/search');

    const main = screen.getByRole('main');
    expect(within(main).getByRole('heading', { name: 'Search' })).toBeInTheDocument();
  });

  test('navigates between pages from the nav', async () => {
    const { router } = renderRoute('/');

    await userEvent.click(screen.getByRole('link', { name: 'Settings' }));

    expect(router.state.location.pathname).toBe('/settings');
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  });

  test('offers a skip link to the main content', () => {
    renderRoute('/');

    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });
});
