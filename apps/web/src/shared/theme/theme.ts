/**
 * The colour theme (spec section 11): a per-device choice kept in localStorage. `system`
 * follows the OS through `prefers-color-scheme`; Tailwind's `dark:` variant follows the `dark`
 * class on <html>. The inline script in index.html applies the same rules before first paint:
 * keep the two in step.
 */

export const THEME_PREFERENCES = Object.freeze(['system', 'light', 'dark'] as const);
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'odin:theme';
export const DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)';
const DEFAULT_PREFERENCE: ThemePreference = 'system';
const DARK_CLASS = 'dark';

function isThemePreference(value: unknown): value is ThemePreference {
  return THEME_PREFERENCES.some((preference) => preference === value);
}

/** The stored choice; `system` when there is none, it is unknown or storage is blocked. */
export function readThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : DEFAULT_PREFERENCE;
  } catch {
    return DEFAULT_PREFERENCE;
  }
}

/**
 * Stores the choice; `system` removes it, so the device keeps following its OS. Blocked or
 * full storage only costs persistence: the choice still applies until the page is reloaded.
 */
export function writeThemePreference(preference: ThemePreference): void {
  try {
    if (preference === DEFAULT_PREFERENCE) localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch (error) {
    console.warn('Could not save the theme preference', error);
  }
}

export function prefersDarkScheme(): boolean {
  return window.matchMedia(DARK_SCHEME_QUERY).matches;
}

export function resolveTheme(preference: ThemePreference, prefersDark: boolean): ResolvedTheme {
  if (preference === 'system') return prefersDark ? 'dark' : 'light';
  return preference;
}

/** Sets the `dark` class and the native `color-scheme` (scrollbars, form controls) on <html>. */
export function applyTheme(theme: ResolvedTheme): void {
  const root = document.documentElement;
  root.classList.toggle(DARK_CLASS, theme === 'dark');
  root.style.colorScheme = theme;
}
