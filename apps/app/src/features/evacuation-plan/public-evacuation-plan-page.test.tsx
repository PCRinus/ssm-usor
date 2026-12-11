import { createStarterPlan, parseEvacuationPlan } from '@ssm-usor/evacuation-plan';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchMock, installFetchMock } from '@/test/api';
import { authFixture } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';

import { EVACUATION_PLAN_DRAFT_STORAGE_KEY } from './draft-storage';
import { PublicEvacuationPlanPage } from './public-evacuation-plan-page';

installFetchMock();

beforeEach(() => {
  window.localStorage.removeItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY);
});

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.removeItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY);
});

describe('public evacuation plan route and page', () => {
  it('renders /plan-de-evacuare without authentication or API calls', async () => {
    const runtime = mountApp(authFixture().client, '/plan-de-evacuare');

    const page = await screen.findByTestId('public-evacuation-plan-page');
    expect(runtime.router.state.location.pathname).toBe('/plan-de-evacuare');
    await waitFor(() => expect(document.title).toBe('Generator plan de evacuare — SSM Ușor'));

    const brandLink = screen.getByTestId('evacuation-plan-brand-link');
    expect(brandLink.getAttribute('href')).toBe('https://ssmusor.ro/plan-de-evacuare/');
    expect(screen.getByRole('heading', { name: 'Plan de evacuare gratuit' })).toBeTruthy();

    const promoLink = screen.getByTestId('evacuation-plan-promo-link');
    expect(promoLink.getAttribute('href')).toBe('https://ssmusor.ro/');
    expect(promoLink.textContent).toContain('Administrezi Documentație SU? Vezi SSM Ușor');
    expect(page.textContent).not.toContain('Salvează la un client');
    expect(page.textContent).not.toMatch(/\.json/i);

    expect(screen.getByTestId('evacuation-plan-save-status').textContent).toContain('Salvat local');
    expect(screen.getByTestId('evacuation-plan-mobile-note').className).toContain('md:hidden');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('renders /plan-de-evacuare immediately even when auth is unconfigured, loading, or errored', async () => {
    const unconfigured = mountApp(null, '/plan-de-evacuare');
    expect(await screen.findByTestId('public-evacuation-plan-page')).toBeTruthy();
    expect(screen.queryByTestId('auth-unavailable')).toBeNull();
    cleanup();
    unconfigured.dispose();

    const loadingAuth = authFixture();
    vi.spyOn(loadingAuth.client, 'getSession').mockImplementation(() => new Promise(() => {}));
    const loading = mountApp(loadingAuth.client, '/plan-de-evacuare');
    expect(await screen.findByTestId('public-evacuation-plan-page')).toBeTruthy();
    expect(screen.queryByTestId('auth-loading')).toBeNull();
    cleanup();
    loading.dispose();

    const errorAuth = authFixture();
    vi.spyOn(errorAuth.client, 'getSession').mockRejectedValue(new Error('network down'));
    const errored = mountApp(errorAuth.client, '/plan-de-evacuare');
    expect(await screen.findByTestId('public-evacuation-plan-page')).toBeTruthy();
    expect(screen.queryByTestId('auth-unavailable')).toBeNull();
    cleanup();
    errored.dispose();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads a valid saved draft from localStorage on mount', () => {
    const saved = createStarterPlan('birou_parter');
    saved.meta.companyName = 'S.C. ATELIER NORD S.R.L.';
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(saved));

    render(<PublicEvacuationPlanPage />);

    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv') as HTMLInputElement;
    expect(companyInput.value).toBe('S.C. ATELIER NORD S.R.L.');
  });

  it.each([
    ['corrupted JSON', '{not-valid-json'],
    ['schema-invalid JSON', JSON.stringify({ version: 99, rooms: 'invalid' })],
  ])('falls back to the starter template when localStorage holds %s', (_label, storedValue) => {
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, storedValue);

    render(<PublicEvacuationPlanPage />);

    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv') as HTMLInputElement;
    expect(companyInput.value).toBe(createStarterPlan('birou_parter').meta.companyName);
  });

  it('falls back cleanly when localStorage is blocked by the browser', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    render(<PublicEvacuationPlanPage />);

    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv') as HTMLInputElement;
    expect(companyInput.value).toBe(createStarterPlan('birou_parter').meta.companyName);
    expect(screen.getByTestId('evacuation-plan-save-status').textContent).toContain(
      'Fără salvare locală'
    );
  });

  it('flushes a pending debounced save on pagehide', () => {
    render(<PublicEvacuationPlanPage />);

    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv');
    fireEvent.change(companyInput, { target: { value: 'S.C. SALVARE RAPIDA S.R.L.' } });
    expect(window.localStorage.getItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY)).toBeNull();

    window.dispatchEvent(new Event('pagehide'));

    const raw = window.localStorage.getItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = parseEvacuationPlan(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.meta.companyName).toBe('S.C. SALVARE RAPIDA S.R.L.');
    }
  });

  it('auto-saves edits to localStorage after the debounce and updates the status cue', async () => {
    render(<PublicEvacuationPlanPage />);

    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv');
    fireEvent.change(companyInput, { target: { value: 'S.C. BETA CONSTRUCT S.R.L.' } });

    expect(screen.getByTestId('evacuation-plan-save-status').textContent).toContain('Se salvează…');
    expect(window.localStorage.getItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY)).toBeNull();

    await waitFor(() => {
      const raw = window.localStorage.getItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY);
      expect(raw).not.toBeNull();
      const parsed = parseEvacuationPlan(raw);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.data.meta.companyName).toBe('S.C. BETA CONSTRUCT S.R.L.');
      }
    });

    expect(screen.getByTestId('evacuation-plan-save-status').textContent).toContain('Salvat local');
  });

  it('handles storage write errors without crashing', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    render(<PublicEvacuationPlanPage />);

    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv');
    fireEvent.change(companyInput, { target: { value: 'S.C. FARA STOCARE S.R.L.' } });

    await waitFor(() => {
      expect(screen.getByTestId('evacuation-plan-save-status').textContent).toContain(
        'Fără salvare locală'
      );
    });
  });

  it('asks for confirmation before clearing the draft and resetting to the starter template', async () => {
    const saved = createStarterPlan('birou_parter');
    saved.meta.companyName = 'S.C. MODIFICAT S.R.L.';
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(saved));

    render(<PublicEvacuationPlanPage />);
    const user = userEvent.setup();

    await user.click(screen.getByTestId('evacuation-plan-reset'));
    expect(screen.getByTestId('evacuation-plan-reset-confirm')).toBeTruthy();

    await user.click(screen.getByTestId('evacuation-plan-reset-confirm-cancel'));
    expect(screen.queryByTestId('evacuation-plan-reset-confirm')).toBeNull();
    expect((screen.getByLabelText('Denumire firmă / obiectiv') as HTMLInputElement).value).toBe(
      'S.C. MODIFICAT S.R.L.'
    );
    expect(window.localStorage.getItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY)).not.toBeNull();

    await user.click(screen.getByTestId('evacuation-plan-reset'));
    await user.click(screen.getByTestId('evacuation-plan-reset-confirm-yes'));

    expect(window.localStorage.getItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY)).toBeNull();
    expect((screen.getByLabelText('Denumire firmă / obiectiv') as HTMLInputElement).value).toBe(
      createStarterPlan('birou_parter').meta.companyName
    );
  });

  it('applies the public 1-posting-point export notice and colophon in print preview', async () => {
    render(<PublicEvacuationPlanPage />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('tab', { name: /Previzualizare tipar/ }));

    expect(screen.getByText(/Plan cu mai multe puncte de afișare:/)).toBeTruthy();
    expect(screen.getByText(/primul punct de afișare/)).toBeTruthy();
    expect(screen.getByText(/în curând/)).toBeTruthy();
    expect(screen.getByText(/Realizat cu ssmusor\.ro/)).toBeTruthy();
  });
});
