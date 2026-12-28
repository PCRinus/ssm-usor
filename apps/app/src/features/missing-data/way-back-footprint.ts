import { useSyncExternalStore } from 'react';

let visible = false;
const listeners = new Set<() => void>();

export function setWayBackBarVisible(next: boolean) {
  if (next === visible) return;
  visible = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const isWayBackBarVisible = () => visible;

export function useWayBackBarVisible() {
  return useSyncExternalStore(subscribe, isWayBackBarVisible, isWayBackBarVisible);
}
