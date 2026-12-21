import {
  FREE_TOOL_FEEDBACK_ENDPOINT,
  FREE_TOOL_FEEDBACK_EVENT,
  FREE_TOOL_FEEDBACK_PROMPT_DELAY_MS,
  FREE_TOOL_FEEDBACK_STORAGE_KEY,
} from '@ssm-usor/contracts/free-tool-feedback';
import { createStarterPlan, parseEvacuationPlan } from '@ssm-usor/evacuation-plan';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  window.localStorage.removeItem(FREE_TOOL_FEEDBACK_STORAGE_KEY);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  window.localStorage.removeItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY);
  window.localStorage.removeItem(FREE_TOOL_FEEDBACK_STORAGE_KEY);
});

describe('public evacuation plan route and page', () => {
  it('renders /plan-de-evacuare with unified top bar, Start dialog on clean visit, and zero API calls', async () => {
    const runtime = mountApp(authFixture().client, '/plan-de-evacuare');

    const page = await screen.findByTestId('public-evacuation-plan-page');
    expect(runtime.router.state.location.pathname).toBe('/plan-de-evacuare');
    await waitFor(() => expect(document.title).toBe('Generator plan de evacuare — SSM Ușor'));

    expect(page.querySelectorAll('header')).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByTestId('evacuation-start-dialog'));
    expect(screen.getByText('Cum începi planul de evacuare?')).toBeTruthy();

    const user = userEvent.setup();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('evacuation-start-dialog')).toBeNull());

    const brandLink = screen.getByTestId('evacuation-plan-brand-link');
    expect(brandLink.getAttribute('href')).toBe('https://ssmusor.ro/plan-de-evacuare/');
    expect(screen.getByRole('heading', { name: 'Plan de evacuare gratuit' })).toBeTruthy();

    const aboutLink = screen.getByTestId('evacuation-plan-about-link');
    expect(aboutLink.getAttribute('href')).toBe('https://ssmusor.ro/');
    expect(aboutLink.textContent).toBe('Ce este SSM Ușor?');
    expect(screen.queryByTestId('evacuation-plan-promo-link')).toBeNull();
    expect(page.textContent).not.toContain('Resetează planul');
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

  it('skips the Start dialog and loads the saved draft on returning visits', () => {
    const saved = createStarterPlan('birou_parter');
    saved.meta.companyName = 'S.C. ATELIER NORD S.R.L.';
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(saved));

    render(<PublicEvacuationPlanPage />);

    expect(screen.queryByTestId('evacuation-start-dialog')).toBeNull();
    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv') as HTMLInputElement;
    expect(companyInput.value).toBe('S.C. ATELIER NORD S.R.L.');
  });

  it.each([
    ['corrupted JSON', '{not-valid-json'],
    ['schema-invalid JSON', JSON.stringify({ version: 99, rooms: 'invalid' })],
  ])(
    'falls back to the starter template and opens Start dialog when localStorage holds %s',
    async (_label, storedValue) => {
      window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, storedValue);

      render(<PublicEvacuationPlanPage />);
      expect(screen.getByTestId('evacuation-start-dialog')).toBeTruthy();

      const user = userEvent.setup();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByTestId('evacuation-start-dialog')).toBeNull());

      const companyInput = screen.getByLabelText('Denumire firmă / obiectiv') as HTMLInputElement;
      expect(companyInput.value).toBe(createStarterPlan('birou_parter').meta.companyName);
    }
  );

  it('hides the local-save indicator cleanly when localStorage is blocked by the browser', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    render(<PublicEvacuationPlanPage />);
    const user = userEvent.setup();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('evacuation-start-dialog')).toBeNull());

    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv') as HTMLInputElement;
    expect(companyInput.value).toBe(createStarterPlan('birou_parter').meta.companyName);
    expect(screen.queryByTestId('evacuation-plan-save-status')).toBeNull();
  });

  it('flushes a pending debounced save on pagehide', () => {
    const saved = createStarterPlan('birou_parter');
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(saved));

    render(<PublicEvacuationPlanPage />);

    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv');
    fireEvent.change(companyInput, { target: { value: 'S.C. SALVARE RAPIDA S.R.L.' } });
    const statusEl = screen.getByTestId('evacuation-plan-save-status');
    expect(statusEl.textContent).toContain('Se salvează…');
    expect(statusEl.getAttribute('data-pending')).toBe('true');

    fireEvent(window, new Event('pagehide'));

    expect(statusEl.textContent).toContain('Salvat local');
    expect(statusEl.getAttribute('data-pending')).toBe('false');
    const raw = window.localStorage.getItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = parseEvacuationPlan(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.meta.companyName).toBe('S.C. SALVARE RAPIDA S.R.L.');
    }
  });

  it('auto-saves edits to localStorage after the debounce and updates the status cue', async () => {
    const saved = createStarterPlan('birou_parter');
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(saved));

    render(<PublicEvacuationPlanPage />);

    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv');
    fireEvent.change(companyInput, { target: { value: 'S.C. BETA CONSTRUCT S.R.L.' } });

    expect(screen.getByTestId('evacuation-plan-save-status').textContent).toContain('Se salvează…');

    await waitFor(
      () => {
        const raw = window.localStorage.getItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY);
        expect(raw).not.toBeNull();
        const parsed = parseEvacuationPlan(raw);
        expect(parsed.ok).toBe(true);
        if (parsed.ok) {
          expect(parsed.data.meta.companyName).toBe('S.C. BETA CONSTRUCT S.R.L.');
        }
      },
      { timeout: 2500 }
    );

    const statusEl = screen.getByTestId('evacuation-plan-save-status');
    expect(statusEl.textContent).toContain('Salvat local');
    expect(statusEl.getAttribute('data-pending')).toBe('false');
  });

  it('handles storage write errors without crashing', async () => {
    const saved = createStarterPlan('birou_parter');
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(saved));

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    render(<PublicEvacuationPlanPage />);

    const companyInput = screen.getByLabelText('Denumire firmă / obiectiv');
    fireEvent.change(companyInput, { target: { value: 'S.C. FARA STOCARE S.R.L.' } });

    await waitFor(
      () => {
        expect(screen.queryByTestId('evacuation-plan-save-status')).toBeNull();
      },
      { timeout: 2500 }
    );
  });

  it('previews and exports whichever posting point is currently selected in print preview', async () => {
    const saved = createStarterPlan('birou_parter');
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(saved));

    const capturedBlobs: Blob[] = [];
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    const origAnchorClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = vi.fn((obj: Blob | MediaSource) => {
      if (obj instanceof Blob) capturedBlobs.push(obj);
      return 'blob:mock-pdf';
    });
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn();

    try {
      render(<PublicEvacuationPlanPage />);
      const user = userEvent.setup();

      await user.click(screen.getByRole('tab', { name: /Previzualizare tipar/ }));
      expect(screen.getByTestId('evacuation-preview-export-note').textContent).toContain(
        'Afiș 1 · Recepție'
      );
      expect(screen.getByText(/Realizat cu ssmusor\.ro/)).toBeTruthy();

      await user.click(screen.getByTestId('evacuation-preview-pin-p2'));
      expect(screen.getByTestId('evacuation-preview-export-note').textContent).toContain(
        'Afiș 2 · Hol central'
      );
      expect(screen.getByText(/Orientare: 180°/)).toBeTruthy();

      await user.click(screen.getByTestId('evacuation-download-pdf'));
      await waitFor(() => expect(capturedBlobs).toHaveLength(1));
      const pdfBlob = capturedBlobs[0]!;
      expect(pdfBlob.type).toBe('application/pdf');
      const header = await pdfBlob.slice(0, 8).text();
      expect(header).toBe('%PDF-1.7');
    } finally {
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
      HTMLAnchorElement.prototype.click = origAnchorClick;
    }
  });

  it('opens the feedback dialog from the manual button and submits a personless PostHog event without plan PII', async () => {
    vi.stubEnv('VITE_POSTHOG_PROJECT_TOKEN', 'phc_test_evac');
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));

    const saved = createStarterPlan('birou_parter');
    saved.meta.companyName = 'S.C. CONFIDENȚIAL S.R.L.';
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(saved));

    render(<PublicEvacuationPlanPage />);
    const user = userEvent.setup();

    await user.click(screen.getByTestId('evacuation-feedback-button'));
    expect(screen.getByTestId('free-tool-feedback-dialog')).toBeTruthy();

    expect(screen.queryByTestId('free-tool-feedback-details')).toBeNull();
    expect(screen.queryByTestId('free-tool-feedback-submit')).toBeNull();

    await user.click(screen.getByTestId('free-tool-feedback-rating-5'));
    expect(screen.getByTestId('free-tool-feedback-details')).toBeTruthy();

    await user.type(screen.getByTestId('free-tool-feedback-message'), 'Foarte bun pentru birouri.');
    await user.type(screen.getByTestId('free-tool-feedback-email'), 'specialist@exemplu.ro');
    await user.click(screen.getByTestId('free-tool-feedback-submit'));

    expect(await screen.findByTestId('free-tool-feedback-success')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(FREE_TOOL_FEEDBACK_ENDPOINT);
    const body = JSON.parse(String(init?.body)) as {
      api_key: string;
      event: string;
      properties: Record<string, unknown>;
    };
    expect(body.api_key).toBe('phc_test_evac');
    expect(body.event).toBe(FREE_TOOL_FEEDBACK_EVENT);
    expect(body.properties.$process_person_profile).toBe(false);
    expect(body.properties.$geoip_disable).toBe(true);
    expect(body.properties.tool).toBe('evacuation_plan');
    expect(body.properties.rating).toBe(5);
    expect(body.properties.trigger).toBe('button');
    expect(body.properties.message).toBe('Foarte bun pentru birouri.');
    expect(body.properties.email).toBe('specialist@exemplu.ro');
    expect(JSON.stringify(body)).not.toContain('CONFIDENȚIAL');
    expect(window.localStorage.getItem(FREE_TOOL_FEEDBACK_STORAGE_KEY)).toContain('submitted');
  });

  it('prompts for feedback once after PDF download and suppresses further prompts after dismiss', async () => {
    const saved = createStarterPlan('birou_parter');
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(saved));

    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    const origAnchorClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = vi.fn(() => 'blob:mock-pdf');
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn();

    try {
      render(<PublicEvacuationPlanPage />);
      const user = userEvent.setup();

      await user.click(screen.getByTestId('evacuation-download-pdf'));
      await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(1));

      expect(
        await screen.findByTestId(
          'free-tool-feedback-dialog',
          {},
          { timeout: FREE_TOOL_FEEDBACK_PROMPT_DELAY_MS + 1500 }
        )
      ).toBeTruthy();

      await user.click(screen.getByRole('button', { name: 'Renunță' }));
      await waitFor(() => expect(screen.queryByTestId('free-tool-feedback-dialog')).toBeNull());
      expect(window.localStorage.getItem(FREE_TOOL_FEEDBACK_STORAGE_KEY)).toContain('dismissed');

      await user.click(screen.getByTestId('evacuation-download-pdf'));
      await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(2));
      await act(async () => {
        await new Promise((resolve) =>
          setTimeout(resolve, FREE_TOOL_FEEDBACK_PROMPT_DELAY_MS + 150)
        );
      });
      expect(screen.queryByTestId('free-tool-feedback-dialog')).toBeNull();
    } finally {
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
      HTMLAnchorElement.prototype.click = origAnchorClick;
    }
  });

  it('shows the email fallback error when sending feedback fails', async () => {
    vi.stubEnv('VITE_POSTHOG_PROJECT_TOKEN', 'phc_test_evac');
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));

    const saved = createStarterPlan('birou_parter');
    window.localStorage.setItem(EVACUATION_PLAN_DRAFT_STORAGE_KEY, JSON.stringify(saved));

    render(<PublicEvacuationPlanPage />);
    const user = userEvent.setup();

    await user.click(screen.getByTestId('evacuation-feedback-button'));
    await user.click(screen.getByTestId('free-tool-feedback-rating-2'));
    await user.click(screen.getByTestId('free-tool-feedback-submit'));

    const alert = await screen.findByTestId('free-tool-feedback-error');
    expect(alert.textContent).toContain('contact@ssmusor.ro');
    expect(window.localStorage.getItem(FREE_TOOL_FEEDBACK_STORAGE_KEY)).toBeNull();
  });
});
