export type ThemeMode = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'leson_theme';

export function normalizeTheme(value: unknown): ThemeMode {
  return value === 'light' ? 'light' : 'dark';
}

export function getThemeColor(theme: ThemeMode): string {
  return theme === 'light' ? '#f5f0e6' : '#0a0a0a';
}

export function readStoredTheme(storage?: Pick<Storage, 'getItem'> | null): ThemeMode {
  try {
    const raw = storage?.getItem(THEME_STORAGE_KEY);
    return normalizeTheme(raw);
  } catch {
    return 'dark';
  }
}

export function writeStoredTheme(
  theme: ThemeMode,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    storage?.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
}
