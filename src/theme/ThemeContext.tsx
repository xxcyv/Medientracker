// Provides the current theme (day/night mode) to the app and applies it to the document root,
// where the CSS picks it up via the data-theme attribute.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ThemeContext, type Theme } from './useTheme';

// Reads the OS-level color scheme preference used as the initial theme.
function getSystemTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Manages day/night mode in memory only; always starts from the device's current setting. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(getSystemTheme);

  useEffect(() => {
    // Exposes the theme to the CSS, which switches its color variables accordingly
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Switches between day and night mode.
  const toggleTheme = useCallback(() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark')), []);

  // Keeps the context value reference stable across renders so consumers don't re-render needlessly.
  const value = useMemo(() => ({ theme, toggleTheme }), [theme, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
