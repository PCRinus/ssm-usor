import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { installFetchMock, mockApi } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { meRecord } from '@/test/records';

import { onlySettingsChange } from './settings-search';

installFetchMock();

const widthListeners = new Set<() => void>();
let width = 1280;

function installWidth(start: number) {
  width = start;
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query === '(max-width: 767px)' ? width < 768 : false;
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => widthListeners.delete(listener),
  }));
}

const turnTo = (next: number) =>
  act(() => {
    width = next;
    widthListeners.forEach((listener) => listener());
  });

afterEach(() => vi.unstubAllGlobals());

function mount(path: string, startWidth = 1280) {
  installWidth(startWidth);
  vi.stubGlobal('scrollTo', vi.fn());
  mockApi((_init, { pathname }) => (pathname === '/me' ? Response.json(meRecord()) : undefined));
  const runtime = mountApp(authFixture(makeSession()).client, path);
  return { runtime, user: userEvent.setup(), href: () => runtime.router.state.location.href };
}

describe('on a desktop', () => {
  it('opens over the page and closes back to it, filters kept', async () => {
    const { runtime, user, href } = mount('/actualizari?luna=2026-11');
    await user.click(await screen.findByTestId('account-menu'));
    await user.click(await screen.findByTestId('account-settings'));

    expect(await screen.findByTestId('settings-window')).toBeTruthy();
    expect(href()).toBe('/actualizari?luna=2026-11&setari=profil');
    expect(document.title).toBe('Setări — SSM Ușor');

    await user.click(screen.getByRole('link', { name: 'Ghiduri' }));
    await screen.findByTestId('settings-guides');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(href()).toBe('/actualizari?luna=2026-11'));
    expect(screen.queryByTestId('settings-window')).toBeNull();
    expect(runtime.router.history.location.state.__TSR_index).toBe(0);
  });

  it('asks before a typed password is thrown away', async () => {
    const { user, href } = mount('/actualizari?setari=profil');
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');

    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Rămâi în setări' }));
    await waitFor(() => expect(screen.queryByTestId('settings-unsaved-dialog')).toBeNull());
    expect(screen.getByTestId<HTMLInputElement>('new-password').value).toBe('ParolaNoua1');
    expect(href()).toBe('/actualizari?setari=profil');

    await user.keyboard('{Escape}');
    await user.click(await screen.findByTestId('settings-unsaved-confirm'));
    await waitFor(() => expect(href()).toBe('/actualizari'));
    expect(screen.queryByTestId('settings-window')).toBeNull();
  });

  it('asks nothing over a current password alone, which browsers fill in', async () => {
    const { user, href } = mount('/actualizari?setari=profil');
    await user.type(await screen.findByTestId('current-password'), 'ParolaVeche1');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(href()).toBe('/actualizari'));
  });

  it('keeps what was typed while another section is open', async () => {
    const { user } = mount('/actualizari?setari=profil');
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');

    await user.click(screen.getByRole('link', { name: 'Ghiduri' }));
    await screen.findByTestId('settings-guides');
    await user.click(screen.getByRole('link', { name: 'Profil' }));
    expect((await screen.findByTestId<HTMLInputElement>('new-password')).value).toBe('ParolaNoua1');
  });

  it('opens nothing for a section that does not exist', async () => {
    mount('/actualizari?setari=altceva');
    await screen.findByTestId('account-menu');
    expect(screen.queryByTestId('settings-window')).toBeNull();
  });
});

describe('on a phone', () => {
  it('takes the place of the page, with the sections as tabs', async () => {
    const { user, href } = mount('/actualizari?setari=profil', 390);
    const page = await screen.findByTestId('settings-page');
    expect(screen.queryByTestId('settings-window')).toBeNull();
    expect(page.parentElement?.querySelector(':scope > .hidden')).toBeTruthy();

    await user.click(screen.getByRole('link', { name: 'Ghiduri' }));
    await screen.findByTestId('settings-guides');
    expect(href()).toBe('/actualizari?setari=ghiduri');
  });

  it('keeps what was typed when the phone is turned', async () => {
    const { user } = mount('/actualizari?setari=profil', 390);
    await user.type(await screen.findByTestId('new-password'), 'ParolaNoua1');

    turnTo(932);
    await screen.findByTestId('settings-window');
    expect(screen.getByTestId<HTMLInputElement>('new-password').value).toBe('ParolaNoua1');
  });
});

describe('a page that asks before it is left', () => {
  const at = (pathname: string, search: object = {}) => ({ pathname, search });

  it('lets the settings open and close over it, and nothing else', () => {
    const page = at('/clienti/unu/documente-ssm/doi', { section: 'a' });
    const settings = at(page.pathname, { section: 'a', setari: 'profil' });
    expect(onlySettingsChange({ current: page, next: settings })).toBe(true);
    expect(onlySettingsChange({ current: settings, next: page })).toBe(true);
    expect(onlySettingsChange({ current: page, next: at(page.pathname) })).toBe(false);
    expect(
      onlySettingsChange({ current: page, next: at('/dashboard', { setari: 'profil' }) })
    ).toBe(false);
  });
});
