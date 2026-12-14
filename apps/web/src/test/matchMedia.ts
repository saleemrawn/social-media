/**
 * jsdom has no `matchMedia`. This fake answers `(prefers-color-scheme: dark)` with a scheme
 * a test sets through `setPrefersDark`, which notifies the listeners like a real OS change.
 * Every other query matches nothing.
 */

const DARK_QUERY = '(prefers-color-scheme: dark)';

type ChangeListener = (event: MediaQueryListEvent) => void;

const listeners = new Set<ChangeListener>();
let prefersDark = false;

function createMediaQueryList(query: string): MediaQueryList {
  const isDarkQuery = query === DARK_QUERY;
  return {
    media: query,
    get matches() {
      return isDarkQuery && prefersDark;
    },
    onchange: null,
    addEventListener: (_type: string, listener: ChangeListener) => {
      if (isDarkQuery) listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: ChangeListener) => {
      listeners.delete(listener);
    },
    addListener: (listener: ChangeListener) => {
      if (isDarkQuery) listeners.add(listener);
    },
    removeListener: (listener: ChangeListener) => {
      listeners.delete(listener);
    },
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
}

export function installMatchMedia(): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: createMediaQueryList,
  });
}

/** Switches the device's colour scheme, notifying every listener. */
export function setPrefersDark(isDark: boolean): void {
  prefersDark = isDark;
  const event = { matches: isDark, media: DARK_QUERY } as MediaQueryListEvent;
  for (const listener of [...listeners]) listener(event);
}

/** Back to a light device with no listeners; `setup.ts` calls it after each test. */
export function resetMatchMedia(): void {
  prefersDark = false;
  listeners.clear();
}
