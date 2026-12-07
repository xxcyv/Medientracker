// Theme (day/night mode) context object and the hook to read it. Kept apart from the provider
// component so that the provider file only exports a component (needed for fast refresh).

import { createContext, useContext } from 'react';

export type Theme = 'light' | 'dark';

export const ThemeContext = createContext<{ theme: Theme; toggleTheme: () => void } | null>(null);

/** Returns the current theme and its toggle function; throws if used outside a ThemeProvider. */
export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within a ThemeProvider');
  return ctx;
}
