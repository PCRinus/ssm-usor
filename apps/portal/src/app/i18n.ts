import { i18n, type Messages } from '@lingui/core';
import { msg } from '@lingui/core/macro';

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

const documentTitle = msg`Portalul SSM Ușor`;

function applyLocale(locale: Locale, messages: Messages) {
  i18n.loadAndActivate({ locale, messages });
  document.documentElement.lang = locale;
  document.title = i18n._(documentTitle);
}

export function activateLocale(locale: Locale): Promise<void> {
  const request = ++latestRequest;
  const cached = loadedCatalogs[locale];
  if (cached) {
    applyLocale(locale, cached);
    return Promise.resolve();
  }
  return catalogLoaders[locale]().then(({ messages }) => {
    loadedCatalogs[locale] = messages;
    if (request !== latestRequest) return;
    applyLocale(locale, messages);
  });
}

export { i18n };
