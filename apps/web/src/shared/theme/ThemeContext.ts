import { createContext } from 'react';
import type { ResolvedTheme, ThemePreference } from './theme';

export interface ThemeContextValue {
  /** What this device chose; `system` follows the OS. */
  preference: ThemePreference;
  /** The theme on screen: the choice, or the OS scheme for `system`. */
  resolvedTheme: ResolvedTheme;
  /** Applies and stores a choice. */
  setPreference: (preference: ThemePreference) => void;
}

/** Provided by `ThemeProvider`; read it with `useTheme`. */
export const ThemeContext = createContext<ThemeContextValue | null>(null);
