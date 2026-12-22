import '@/test/api-mock';

import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { disposeRuntimes, fakeAuthClient, mountPortal } from '@/test/portal';

import { chooseTheme } from './theme';

const darkQuery = '(prefers-color-scheme: dark)';
const page = document.documentElement;
let systemChanged: () => void;
let systemIsDark = false;
let watching = 0;

beforeEach(() => {
  systemIsDark = false;
  watching = 0;
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query === darkQuery && systemIsDark;
    },
    addEventListener: (_: string, listener: () => void) => {
      if (query !== darkQuery) return;
      systemChanged = listener;
      watching += 1;
    },
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  disposeRuntimes();
  act(() => chooseTheme('auto'));
});

const pick = async (theme: string) => {
  const person = userEvent.setup();
  await person.click(await screen.findByTestId('theme'));
  await person.click(await screen.findByTestId(`theme-${theme}`));
};

describe('the light and dark setting', () => {
  it('follows the device until the reader chooses, also when the device changes', async () => {
    mountPortal(fakeAuthClient(), '/sign-in');
    expect(await screen.findByRole('button', { name: 'Aspect: Automat' })).toBeTruthy();
    expect(page.classList.contains('dark')).toBe(false);

    systemIsDark = true;
    act(() => systemChanged());

    expect(page.classList.contains('dark')).toBe(true);
    expect(screen.getByAltText('SSM Ușor').getAttribute('src')).toBe('/brand/logo-dark.png');
  });

  it('listens to the device once, however many buttons and pictures ask', async () => {
    mountPortal(fakeAuthClient(), '/sign-in');
    await screen.findByTestId('theme');

    expect(watching).toBe(1);
  });

  it('keeps the choice over the device and remembers it', async () => {
    systemIsDark = true;
    mountPortal(fakeAuthClient(), '/sign-in');

    await pick('light');

    expect(page.classList.contains('dark')).toBe(false);
    expect(screen.getByRole('button', { name: 'Aspect: Luminos' })).toBeTruthy();
    expect(localStorage.getItem('ssm-usor.portal.theme')).toBe('light');

    await pick('auto');
    expect(page.classList.contains('dark')).toBe(true);
  });
});
