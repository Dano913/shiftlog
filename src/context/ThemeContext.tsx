import React, { useCallback, useEffect, useState } from 'react';
import {
  getThemeColor,
  readStoredTheme,
  writeStoredTheme,
  type ThemeMode,
} from '../utils/theme';
import { ThemeContext } from './useTheme';

function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'light') {
    root.dataset.theme = 'light';
    root.classList.remove('dark');
  } else {
    delete root.dataset.theme;
    root.classList.add('dark');
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', getThemeColor(theme));
  }
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeMode>(() =>
    readStoredTheme(typeof window !== 'undefined' ? window.localStorage : null)
  );

  useEffect(() => {
    applyThemeToDocument(theme);
    writeStoredTheme(theme, typeof window !== 'undefined' ? window.localStorage : null);
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
