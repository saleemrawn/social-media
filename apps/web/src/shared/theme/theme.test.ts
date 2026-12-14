import { afterEach, describe, expect, test, vi } from 'vitest';
import { setPrefersDark } from '@/test/matchMedia';
import {
  applyTheme,
  prefersDarkScheme,
  readThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  writeThemePreference,
} from './theme';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('readThemePreference', () => {
  test('is system when nothing is stored', () => {
    expect(readThemePreference()).toBe('system');
  });

  test.each(['light', 'dark', 'system'] as const)('reads a stored %s', (preference) => {
    localStorage.setItem(THEME_STORAGE_KEY, preference);

    expect(readThemePreference()).toBe(preference);
  });

  test('is system when the stored value is not a preference', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');

    expect(readThemePreference()).toBe('system');
  });

  test('is system when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    expect(readThemePreference()).toBe('system');
  });
});

describe('writeThemePreference', () => {
  test.each(['light', 'dark'] as const)('stores %s', (preference) => {
    writeThemePreference(preference);

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(preference);
  });

  test('removes the stored choice for system, so the device keeps following its OS', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    writeThemePreference('system');

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  test('warns rather than throws when storage cannot be written', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });

    expect(() => writeThemePreference('dark')).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe('resolveTheme', () => {
  test.each([
    ['light', false, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
    ['system', false, 'light'],
    ['system', true, 'dark'],
  ] as const)('%s on a device preferring dark: %s is %s', (preference, prefersDark, expected) => {
    expect(resolveTheme(preference, prefersDark)).toBe(expected);
  });
});

describe('prefersDarkScheme', () => {
  test("follows the device's colour scheme", () => {
    expect(prefersDarkScheme()).toBe(false);

    setPrefersDark(true);

    expect(prefersDarkScheme()).toBe(true);
  });
});

describe('applyTheme', () => {
  test('dark adds the dark class and colour scheme to the root', () => {
    applyTheme('dark');

    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  test('light removes the dark class', () => {
    applyTheme('dark');

    applyTheme('light');

    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('light');
  });
});
