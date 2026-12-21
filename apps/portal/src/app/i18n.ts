import { i18n, type Messages } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useSyncExternalStore } from 'react';

import { messages as ro } from '@/locales/ro/messages';

const catalogLoaders = {
  ro: () => Promise.resolve({ messages: ro }),
  en: () => import('@/locales/en/messages'),
} satisfies Record<string, () => Promise<{ messages: Messages }>>;

export type Locale = keyof typeof catalogLoaders;

export const sourceLocale: Locale = 'ro';

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && Object.hasOwn(catalogLoaders, value);

const loadedCatalogs: Partial<Record<Locale, Messages>> = { ro };
let latestRequest = 0;
let requestedLocale: Locale | null = null;
const requestedListeners = new Set<() => void>();

function setRequestedLocale(locale: Locale | null) {
  if (requestedLocale === locale) return;
  requestedLocale = locale;
  requestedListeners.forEach((listener) => listener());
}

function subscribeRequestedLocale(listener: () => void) {
  requestedListeners.add(listener);
  return () => {
    requestedListeners.delete(listener);
  };
}

export const getRequestedLocale = () => requestedLocale;

export function useRequestedLocale() {
  return useSyncExternalStore(subscribeRequestedLocale, getRequestedLocale, getRequestedLocale);
}

const documentTitle = msg`Portalul SSM Ușor`;

function applyLocale(locale: Locale, messages: Messages) {
  i18n.loadAndActivate({ locale, messages });
  document.documentElement.lang = locale;
  document.title = i18n._(documentTitle);
}

export function activateLocale(locale: Locale): Promise<void> {
  const request = ++latestRequest;
  setRequestedLocale(locale);
  const cached = loadedCatalogs[locale];
  if (cached) {
    applyLocale(locale, cached);
    return Promise.resolve();
  }
  return catalogLoaders[locale]().then(
    ({ messages }) => {
      loadedCatalogs[locale] = messages;
      if (request !== latestRequest) return;
      applyLocale(locale, messages);
    },
    (error) => {
      if (request !== latestRequest) return;
      setRequestedLocale(isLocale(i18n.locale) ? i18n.locale : null);
      throw error;
    }
  );
}

export { i18n };
