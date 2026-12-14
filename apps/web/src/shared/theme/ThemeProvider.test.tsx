import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import { setPrefersDark } from '@/test/matchMedia';
import { THEME_STORAGE_KEY } from './theme';
import { ThemeProvider } from './ThemeProvider';
import { useTheme } from './useTheme';

/** Shows the theme and offers each choice, like the Appearance tab. */
function ThemeProbe() {
  const { preference, resolvedTheme, setPreference } = useTheme();
  return (
    <>
      <p>
        {preference} → {resolvedTheme}
      </p>
      <button type="button" onClick={() => setPreference('dark')}>
        Dark
      </button>
      <button type="button" onClick={() => setPreference('system')}>
        System
      </button>
    </>
  );
}

function renderProvider() {
  return render(
    <ThemeProvider>
      <ThemeProbe />
    </ThemeProvider>,
  );
}

const root = () => document.documentElement;

/** A `storage` event as another tab's write fires it. */
function storageChangedElsewhere(key: string, newValue: string | null): void {
  if (newValue === null) localStorage.removeItem(key);
  else localStorage.setItem(key, newValue);
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
  });
}

describe('ThemeProvider', () => {
  test('follows a light device by default', () => {
    renderProvider();

    expect(screen.getByText('system → light')).toBeInTheDocument();
    expect(root()).not.toHaveClass('dark');
    expect(root().style.colorScheme).toBe('light');
  });

  test('follows a dark device by default', () => {
    setPrefersDark(true);

    renderProvider();

    expect(screen.getByText('system → dark')).toBeInTheDocument();
    expect(root()).toHaveClass('dark');
  });

  test('starts from the stored choice', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    renderProvider();

    expect(screen.getByText('dark → dark')).toBeInTheDocument();
    expect(root()).toHaveClass('dark');
  });

  test('applies and stores a new choice', async () => {
    renderProvider();

    await userEvent.click(screen.getByRole('button', { name: 'Dark' }));

    expect(screen.getByText('dark → dark')).toBeInTheDocument();
    expect(root()).toHaveClass('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  test('going back to system removes the stored choice and follows the device', async () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    renderProvider();

    await userEvent.click(screen.getByRole('button', { name: 'System' }));

    expect(screen.getByText('system → light')).toBeInTheDocument();
    expect(root()).not.toHaveClass('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  test('on system, follows the device changing its colour scheme', () => {
    renderProvider();

    act(() => setPrefersDark(true));

    expect(root()).toHaveClass('dark');

    act(() => setPrefersDark(false));

    expect(root()).not.toHaveClass('dark');
  });

  test('a chosen theme ignores the device changing its colour scheme', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    renderProvider();

    act(() => setPrefersDark(true));

    expect(screen.getByText('light → light')).toBeInTheDocument();
    expect(root()).not.toHaveClass('dark');
  });

  test('follows a choice made in another tab', () => {
    renderProvider();

    storageChangedElsewhere(THEME_STORAGE_KEY, 'dark');

    expect(root()).toHaveClass('dark');

    storageChangedElsewhere(THEME_STORAGE_KEY, null);

    expect(screen.getByText('system → light')).toBeInTheDocument();
  });

  test('follows another tab clearing all storage', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    renderProvider();

    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });

    expect(root()).not.toHaveClass('dark');
  });

  test("ignores another tab's change to an unrelated key", () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    renderProvider();

    storageChangedElsewhere('other', 'value');

    expect(screen.getByText('dark → dark')).toBeInTheDocument();
  });

  test('useTheme throws outside the provider', () => {
    expect(() => render(<ThemeProbe />)).toThrow('useTheme must be used inside a ThemeProvider');
  });
});
