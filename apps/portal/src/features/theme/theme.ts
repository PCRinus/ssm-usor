import { useSyncExternalStore } from 'react';

export type Theme = 'auto' | 'light' | 'dark';

// index.html reads the same key before the first paint.
const storageKey = 'ssm-usor.portal.theme';

const system = () => window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();
let chosen = readTheme();

// Storage can be unavailable (a private window, blocked site data); the choice then lasts until
// the page is closed.
function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(storageKey);
    return stored === 'light' || stored === 'dark' ? stored : 'auto';
  } catch {
    return 'auto';
  }
}

const isDark = () => chosen === 'dark' || (chosen === 'auto' && system().matches);

function apply() {
  document.documentElement.classList.toggle('dark', isDark());
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  const media = system();
  listeners.add(listener);
  media.addEventListener('change', apply);
  return () => {
    listeners.delete(listener);
    media.removeEventListener('change', apply);
  };
}

export function chooseTheme(theme: Theme) {
  chosen = theme;
  try {
    localStorage.setItem(storageKey, theme);
  } catch {
    // Kept in memory only.
  }
  apply();
}

export const useTheme = () => useSyncExternalStore(subscribe, () => chosen);
export const useIsDark = () => useSyncExternalStore(subscribe, isDark);
