import { act, screen, waitFor } from '@testing-library/react';
import type { Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mountedRoots: Root[] = [];
const createdRuntimes: Array<{ dispose: () => void }> = [];

vi.mock('react-dom/client', async () => {
  const actual = await vi.importActual<typeof import('react-dom/client')>('react-dom/client');
  return {
    ...actual,
    createRoot: (...args: Parameters<typeof actual.createRoot>) => {
      const root = actual.createRoot(...args);
      mountedRoots.push(root);
      return root;
    },
  };
});

vi.mock('@/app/portal-runtime', async () => {
  const actual =
    await vi.importActual<typeof import('@/app/portal-runtime')>('@/app/portal-runtime');
  return {
    ...actual,
    createPortalRuntime: (...args: Parameters<typeof actual.createPortalRuntime>) => {
      const runtime = actual.createPortalRuntime(...args);
      createdRuntimes.push(runtime);
      return runtime;
    },
  };
});

vi.mock('@/locales/en/messages', () => {
  throw new Error('Chunk load failed');
});

vi.mock('@/lib/supabase', () => ({
  supabase: null,
}));

afterEach(async () => {
  for (const root of mountedRoots.splice(0)) {
    act(() => root.unmount());
  }
  for (const runtime of createdRuntimes.splice(0)) {
    runtime.dispose();
  }
  const { resetReloadStore } = await import('@/features/reload/reload-store');
  act(() => resetReloadStore());
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('portal startup', () => {
  it('falls back to Romanian and mounts with the reload dialog when the English catalog fails to load', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US', 'en']);
    const root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);

    await import('@/main');

    expect(await screen.findByTestId('auth-unavailable')).toBeTruthy();
    expect(await screen.findByTestId('reload-dialog')).toBeTruthy();
    expect(screen.getByText('Pagina trebuie reîncărcată')).toBeTruthy();
    await waitFor(() => expect(document.documentElement.lang).toBe('ro'));
    expect(document.title).toBe('Portalul SSM Ușor');
  });
});
