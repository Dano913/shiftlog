import assert from 'node:assert/strict';
import test from 'node:test';
import {
  THEME_STORAGE_KEY,
  getThemeColor,
  normalizeTheme,
  readStoredTheme,
  writeStoredTheme,
} from './theme.ts';

test('normalizeTheme devuelve dark por defecto y acepta light', () => {
  assert.equal(normalizeTheme('light'), 'light');
  assert.equal(normalizeTheme('dark'), 'dark');
  assert.equal(normalizeTheme(null), 'dark');
  assert.equal(normalizeTheme('otro'), 'dark');
});

test('getThemeColor devuelve negro en oscuro y beige en claro', () => {
  assert.equal(getThemeColor('dark'), '#0a0a0a');
  assert.equal(getThemeColor('light'), '#f5f0e6');
});

test('readStoredTheme y writeStoredTheme persisten la preferencia sin fallar', () => {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
  assert.equal(readStoredTheme(storage), 'dark');
  writeStoredTheme('light', storage);
  assert.equal(mem.get(THEME_STORAGE_KEY), 'light');
  assert.equal(readStoredTheme(storage), 'light');
});
