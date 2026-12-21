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
  let resolve!: (value: { messages: Messages } | undefined) => void;
  let reject!: (reason?: unknown) => void;
  const pending = new Promise<{ messages: Messages } | undefined>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  vi.doMock('@/locales/en/messages', () => {
    requested = true;
    return pending;
  });
  return {
    wasRequested: () => requested,
    resolve: () => resolve({ messages: realEnMessages }),
    resolveUndefined: () => resolve(undefined),
    reject: (reason: unknown) => reject(reason),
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

  it('ignores a cancelled English catalog preload error and failure without opening the reload dialog', async () => {
    const person = userEvent.setup();
    const english = await deferEnglishCatalog();
    const { activateLocale, i18n, sourceLocale } = await import('@/app/i18n');
    const { DeviceLanguageSwitch } = await import('./language-switch');
    const { ReloadPrompts } = await import('@/features/reload/reload-prompts');
    const { resetReloadStore } = await import('@/features/reload/reload-store');
    resetReloadStore();
    await activateLocale(sourceLocale);

    render(
      <I18nProvider i18n={i18n}>
        <DeviceLanguageSwitch />
        <ReloadPrompts running="local" />
      </I18nProvider>
    );

    await person.click(screen.getByTestId('language-en'));
    await waitFor(() => expect(english.wasRequested()).toBe(true));

    await person.click(screen.getByTestId('language-ro'));

    const preloadError = Object.assign(new Event('vite:preloadError', { cancelable: true }), {
      payload: new Error('Failed to fetch dynamically imported module: /assets/messages-abc.js'),
    });
    const safariPreloadError = Object.assign(new Event('vite:preloadError', { cancelable: true }), {
      payload: new TypeError('Importing a module script failed.'),
    });
    act(() => {
      window.dispatchEvent(preloadError);
      window.dispatchEvent(safariPreloadError);
    });
    expect(preloadError.defaultPrevented).toBe(false);
    expect(safariPreloadError.defaultPrevented).toBe(false);

    english.reject(new Error('network error'));
    await flushMicrotasks();

    expect(i18n.locale).toBe('ro');
    expect(screen.getByTestId('language-ro').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('reload-dialog')).toBeNull();
  });

  it('rolls back requestedLocale and opens the reload dialog if an active English import resolves to undefined', async () => {
    const person = userEvent.setup();
    const { activateLocale, catalogLoaders, getRequestedLocale, i18n, sourceLocale } =
      await import('@/app/i18n');
    let resolveUndefined!: () => void;
    const loaderSpy = vi.spyOn(catalogLoaders, 'en').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUndefined = () => resolve(undefined);
        })
    );
    const { DeviceLanguageSwitch } = await import('./language-switch');
    const { ReloadPrompts } = await import('@/features/reload/reload-prompts');
    const { resetReloadStore } = await import('@/features/reload/reload-store');
    resetReloadStore();
    await activateLocale(sourceLocale);

    render(
      <I18nProvider i18n={i18n}>
        <DeviceLanguageSwitch />
        <ReloadPrompts running="local" />
      </I18nProvider>
    );

    await person.click(screen.getByTestId('language-en'));
    await waitFor(() => expect(loaderSpy).toHaveBeenCalledTimes(1));

    resolveUndefined();
    await flushMicrotasks();

    expect(i18n.locale).toBe('ro');
    expect(getRequestedLocale()).toBe('ro');
    expect(screen.getByTestId('language-ro').getAttribute('aria-pressed')).toBe('true');
    expect(await screen.findByTestId('reload-dialog')).toBeTruthy();
  });
});
