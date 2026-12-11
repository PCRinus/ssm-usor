import { type CalculatorState, normalizeStoredState } from './model';

export const storageKey = 'ssmusor:risk-calculator:v1';

export function loadSavedState(): CalculatorState | null {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    return normalizeStoredState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveState(state: CalculatorState): boolean {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
