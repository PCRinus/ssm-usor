import type { Messages } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { Trans } from '@lingui/react/macro';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

async function deferEnglishCatalog() {
  const { messages: realEnMessages } = await vi.importActual<{ messages: Messages }>(
    '@/locales/en/messages'
  );
  let requested = false;
  let resolve!: (value: { messages: Messages }) => void;
  const pending = new Promise<{ messages: Messages }>((res) => {
    resolve = res;
  });
  vi.doMock('@/locales/en/messages', () => {
    requested = true;
    return pending;
  });
  return {
    wasRequested: () => requested,
    resolve: () => resolve({ messages: realEnMessages }),
  };
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('locale race conditions', () => {
  it('keeps Romanian when useActiveLocale switches ro -> en -> ro before the English catalog resolves', async () => {
    const english = await deferEnglishCatalog();
    const { activateLocale, i18n, sourceLocale } = await import('@/app/i18n');
    const { useActiveLocale } = await import('./locale');
    await activateLocale(sourceLocale);

    function Harness({ locale }: { locale: 'ro' | 'en' }) {
      useActiveLocale(locale);
      return (
        <h1>
          <Trans>Intră în portal</Trans>
        </h1>
      );
    }

    const { rerender } = render(
      <I18nProvider i18n={i18n}>
        <Harness locale="ro" />
      </I18nProvider>
    );

    rerender(
      <I18nProvider i18n={i18n}>
        <Harness locale="en" />
      </I18nProvider>
    );

    await waitFor(() => expect(english.wasRequested()).toBe(true));
    expect(i18n.locale).toBe('ro');

    rerender(
      <I18nProvider i18n={i18n}>
        <Harness locale="ro" />
      </I18nProvider>
    );

    english.resolve();
    await flushMicrotasks();

    expect(i18n.locale).toBe('ro');
    expect(document.documentElement.lang).toBe('ro');
    expect(screen.getByRole('heading', { name: 'Intră în portal' })).toBeTruthy();
  });

  it('cancels a pending English load when clicking RO in LanguageSwitch while EN is still loading', async () => {
    const person = userEvent.setup();
    const english = await deferEnglishCatalog();
    const { activateLocale, i18n, sourceLocale } = await import('@/app/i18n');
    const { DeviceLanguageSwitch } = await import('./language-switch');
    await activateLocale(sourceLocale);

    render(
      <I18nProvider i18n={i18n}>
        <h1>
          <Trans>Intră în portal</Trans>
        </h1>
        <DeviceLanguageSwitch />
      </I18nProvider>
    );

    await person.click(screen.getByTestId('language-en'));
    await waitFor(() => expect(english.wasRequested()).toBe(true));
    expect(screen.getByTestId('language-en').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('language-ro').getAttribute('aria-pressed')).toBe('false');

    await person.click(screen.getByTestId('language-ro'));
    expect(screen.getByTestId('language-ro').getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('ssm-usor.portal.language')).toBe('ro');

    english.resolve();
    await flushMicrotasks();

    expect(i18n.locale).toBe('ro');
    expect(document.documentElement.lang).toBe('ro');
    expect(screen.getByRole('heading', { name: 'Intră în portal' })).toBeTruthy();
  });
});
