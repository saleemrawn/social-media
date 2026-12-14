import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';
import { aCurrentUser, aMe } from '@/test/fixtures';
import { setPrefersDark } from '@/test/matchMedia';
import { renderRoute } from '@/test/renderRoute';
import { server } from '@/test/server';

const ALICE = aCurrentUser();
const THEME_KEY = 'odin:theme';

async function renderAppearance() {
  // Settings opens on Profile, which loads `GET /me`.
  server.use(http.get('/api/me', () => HttpResponse.json(aMe(ALICE))));
  const events = userEvent.setup();
  const result = renderRoute('/settings', { signedInAs: ALICE });
  await events.click(await screen.findByRole('tab', { name: 'Appearance' }));
  return { events, ...result };
}

const themeOption = (name: string) => screen.getByRole('radio', { name });
const root = () => document.documentElement;

describe('Appearance settings', () => {
  test('has a Theme section offering System, Light and Dark, on System by default', async () => {
    await renderAppearance();

    expect(screen.getByRole('heading', { level: 2, name: 'Theme' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Theme' })).toBeInTheDocument();
    expect(themeOption('System')).toBeChecked();
    expect(themeOption('System')).toHaveAccessibleDescription("Match your device's setting");
    expect(themeOption('Light')).not.toBeChecked();
    expect(themeOption('Dark')).not.toBeChecked();
  });

  test('choosing Dark applies it at once and remembers it on this device', async () => {
    const { events } = await renderAppearance();

    await events.click(themeOption('Dark'));

    expect(themeOption('Dark')).toBeChecked();
    expect(root()).toHaveClass('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  });

  test('choosing Light keeps the app light on a dark device', async () => {
    setPrefersDark(true);
    const { events } = await renderAppearance();
    expect(root()).toHaveClass('dark');

    await events.click(themeOption('Light'));

    expect(root()).not.toHaveClass('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
  });

  test('shows the choice stored on this device', async () => {
    localStorage.setItem(THEME_KEY, 'dark');

    await renderAppearance();

    expect(themeOption('Dark')).toBeChecked();
  });

  test('going back to System forgets the choice and follows the device again', async () => {
    localStorage.setItem(THEME_KEY, 'dark');
    const { events } = await renderAppearance();

    await events.click(themeOption('System'));

    expect(localStorage.getItem(THEME_KEY)).toBeNull();
    expect(root()).not.toHaveClass('dark');
    act(() => setPrefersDark(true));
    expect(root()).toHaveClass('dark');
  });

  test('the choice applies on signed-out pages too', async () => {
    localStorage.setItem(THEME_KEY, 'dark');

    renderRoute('/login');

    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(root()).toHaveClass('dark');
  });
});
