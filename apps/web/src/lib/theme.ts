import { useCallback, useState } from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'chatagg:theme';

/** Событие: эффективная тема изменилась (data-theme на <html> обновлён). */
export const THEME_EVENT = 'chatagg:theme-change';

export const THEME_LABELS: Record<ThemeMode, string> = {
  system: 'Системная',
  light: 'Светлая',
  dark: 'Тёмная',
};

function prefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Сохранённый режим; по умолчанию — системный. */
export function readThemeMode(): ThemeMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  } catch {
    // приватный режим браузера — не критично
  }
  return 'system';
}

/**
 * Применяет режим: в data-theme на <html> всегда пишется эффективная тема
 * (light | dark), режим сохраняется и публикуется событие смены темы.
 */
export function applyThemeMode(mode: ThemeMode): void {
  const resolved: ResolvedTheme =
    mode === 'system' ? (prefersDark() ? 'dark' : 'light') : mode;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // приватный режим браузера — не критично
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

/** Вызвать один раз при старте: применить сохранённый режим и следить за системой. */
export function initTheme(): void {
  applyThemeMode(readThemeMode());
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (readThemeMode() === 'system') applyThemeMode('system');
  });
}

/** Режим темы + сеттер (применяет и сохраняет). */
export function useThemeMode(): [ThemeMode, (mode: ThemeMode) => void] {
  const [mode, setMode] = useState<ThemeMode>(readThemeMode);
  const setTheme = useCallback((next: ThemeMode) => {
    applyThemeMode(next);
    setMode(next);
  }, []);
  return [mode, setTheme];
}

/** Следующий режим по кругу: системная → светлая → тёмная → системная. */
export function nextThemeMode(mode: ThemeMode): ThemeMode {
  return mode === 'system' ? 'light' : mode === 'light' ? 'dark' : 'system';
}
