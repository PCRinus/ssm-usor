import { useSyncExternalStore } from 'react';

let clearance: number | null = null;
const listeners = new Set<() => void>();

export function setWayBackBarClearance(next: number | null) {
  if (next === clearance) return;
  clearance = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getWayBackBarClearance = () => clearance;

export const isWayBackBarVisible = () => clearance !== null;

export function useWayBackBarClearance() {
  return useSyncExternalStore(subscribe, getWayBackBarClearance, getWayBackBarClearance);
}
