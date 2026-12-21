import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/locales/en/messages', () => {
  throw new Error('Chunk load failed');
});

vi.mock('@/lib/supabase', () => ({
  supabase: null,
}));

afterEach(async () => {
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
