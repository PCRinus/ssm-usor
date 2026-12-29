import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  FireEquipmentListResponse,
  FireInstallationListResponse,
  ImportListResponse,
} from '@/api/generated/api';
import {
  combineToasterOffset,
  guideDesktopClearance,
  guidePhoneBarClearance,
  setGuideFootprint,
} from '@/features/setup-guide/toast-offset';
import { installFetchMock, mockApi as mockRoutes } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import {
  clientId,
  clientRecord,
  documentDetailsRecord,
  fireSafetyRecord,
  jobPositionId,
  jobPositionRecord,
  workplaceListItem,
} from '@/test/records';

import { currentWayBack, endWayBack, startWayBack } from './way-back';
import { getWayBackBarClearance } from './way-back-footprint';

const sampleClient = clientRecord({
  tradeRegisterNumber: 'J40/1234/2019',
  addressLine: 'Calea Victoriei 122A',
});

const evaluationId = '8a7b6c5d-4e3f-4a2b-8c1d-0e9f8a7b6c5d';

function mockApi({
  readiness = {
    ready: false,
    missing: ['client.representativeRole', 'responsible.first_aid'] as string[],
    incompleteRiskEvaluations: [] as {
      evaluationId: string | null;
      kind: string;
      jobPositionId: string | null;
      name: string;
      missing: string[];
    }[],
    waitingDocuments: [] as { typeKey: string; missing: string[] }[],
  },
  documents = [] as {
    id: string;
    clientId: string;
    typeKey: string;
    title: string;
    decisionNumber: number | null;
    period: number | null;
    editable: boolean;
    draft: unknown;
    issued: unknown;
  }[],
  workplaces = [workplaceListItem()],
} = {}) {
  let currentReadiness = readiness;
  mockRoutes((init, { pathname, search }) => {
    const method = init?.method ?? 'GET';
    if (pathname === `/clients/${clientId}`) return Response.json({ client: sampleClient });
    if (pathname === `/clients/${clientId}/documents`) {
      return Response.json({
        items: documents,
        lastGeneration: null,
        firstDecisionNumber: null,
        notApplicable: [],
        currentEmployeeCount: 6,
      });
    }
    if (pathname === `/clients/${clientId}/documents/jobs/current`) {
      return Response.json({ job: null });
    }
    if (pathname === `/clients/${clientId}/documents/readiness`) {
      return Response.json({
        currentEmployeeCount: 6,
        hints: [],
        workersRepresentativeClash: null,
        undecidedJobPositions: [],
        unansweredRiskSheets: { positions: [], workplaces: [] },
        incompleteFireSubstances: [],
        workplacesWithoutExtinguisher: [],
        ...currentReadiness,
      });
    }
    if (pathname === '/documents/behind') return Response.json({ items: [] });
    if (pathname === `/clients/${clientId}/document-details`) {
      if (method === 'PATCH') {
        currentReadiness = {
          ...currentReadiness,
          missing: currentReadiness.missing.filter((code) => code !== 'client.representativeRole'),
        };
      }
      return Response.json({
        documentDetails: documentDetailsRecord({ legalRepresentativeName: 'Maria Popescu' }),
      });
    }
    if (pathname === `/clients/${clientId}/fire-safety`) {
      return Response.json({ fireSafety: fireSafetyRecord(), exists: false });
    }
    if (pathname === `/clients/${clientId}/fire-equipment`) {
      return Response.json({ items: [] } satisfies FireEquipmentListResponse);
    }
    if (pathname === `/clients/${clientId}/fire-installations`) {
      return Response.json({ items: [] } satisfies FireInstallationListResponse);
    }
    if (pathname === `/clients/${clientId}/workplaces`) {
      return Response.json({ items: workplaces });
    }
    if (pathname.startsWith(`/clients/${clientId}/workplaces/`) && method === 'PUT') {
      currentReadiness = {
        ...currentReadiness,
        waitingDocuments: [],
      };
      return Response.json({ workplace: workplaces[0] });
    }
    if (pathname.startsWith(`/clients/${clientId}/workplaces/`) && method === 'DELETE') {
      currentReadiness = {
        ...currentReadiness,
        missing: [],
        waitingDocuments: [],
        ready: true,
      };
      return new Response(null, { status: 204 });
    }
    if (pathname === '/organization/members') {
      return Response.json({ items: [] });
    }
    if (pathname === '/organization/authorizations') {
      return Response.json({
        authorizations: {
          certificateNumber: null,
          certificateIssuedOn: null,
          certificateIssuer: null,
          fireSafetyTechnicianName: null,
          fireSafetyTechnicianCertificate: null,
          riskEvaluatorName: null,
          riskEvaluatorTitle: null,
          headOfServiceName: null,
          headOfServiceTitle: null,
        },
      });
    }
    if (pathname === `/clients/${clientId}/responsible-persons`) {
      return Response.json({ items: [] });
    }
    if (pathname === `/clients/${clientId}/job-positions`) {
      return Response.json({ items: [jobPositionRecord()] });
    }
    if (pathname === `/clients/${clientId}/job-positions/${jobPositionId}/risk-evaluation`) {
      return Response.json({
        evaluation: {
          id: evaluationId,
          clientId,
          kind: 'job_position',
          jobPosition: { id: jobPositionId, name: 'Barista', archived: false },
          name: null,
          meansOfProduction: null,
          workEnvironment: null,
          exposure: '8 ore / zi',
          workTask: null,
          exposedPersons: null,
          globalRiskLevel: 4,
          factors: [],
          createdAt: '2026-09-17T10:00:00+00:00',
          updatedAt: '2026-09-17T10:00:00+00:00',
        },
      });
    }
    if (pathname === `/clients/${clientId}/employees`) {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0 });
    }
    if (pathname === `/clients/${clientId}/owner-notes`) {
      return Response.json({ notes: { body: '', updatedAt: null } });
    }
    if (`${pathname}${search}` === `/imports?clientId=${clientId}&kind=client&status=confirmed`) {
      return Response.json({ items: [] } satisfies ImportListResponse);
    }
  });
}

afterEach(() => {
  cleanup();
  endWayBack();
  setGuideFootprint(null);
  vi.restoreAllMocks();
});

installFetchMock();

describe('persistent contextual return bar', () => {
  it('stays hidden on the source page, updates live after a save, chains to the next item, and returns', async () => {
    mockApi();
    const runtime = mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm`
    );
    const user = userEvent.setup();

    expect(screen.queryByTestId('way-back-bar')).toBeNull();
    await user.click(await screen.findByTestId('documents-generate'));
    const dialog = await screen.findByTestId('generate-documents-dialog');
    const firstRow = (await within(dialog).findAllByTestId('generate-missing-row'))[0]!;
    await user.click(firstRow);

    await waitFor(() =>
      expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}/detalii`)
    );
    const bar = await screen.findByTestId('way-back-bar');
    expect(within(bar).getByTestId('way-back-origin').textContent).toBe('Documentație SSM');
    expect(within(bar).getByTestId('way-back-remaining').textContent).toBe('2 de completat');
    expect(within(bar).getByRole('button', { name: 'Înapoi la Documentație SSM' })).toBe(
      within(bar).getByTestId('way-back-return')
    );
    expect(within(bar).getByTestId('way-back-next').textContent).toContain('Următorul pas');

    // Saving a legal representative field centrally invalidates readiness and drops the bar count.
    const roleInput = await screen.findByTestId('details-representative-role');
    await user.type(roleInput, 'Administrator');
    await user.click(screen.getByTestId('legal-representative-save'));
    expect(await screen.findByText('Reprezentantul legal a fost salvat.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Înapoi la generare' })).toBeNull();
    await waitFor(() =>
      expect(within(bar).getByTestId('way-back-remaining').textContent).toBe('1 de completat')
    );

    await user.click(within(bar).getByTestId('way-back-next'));
    await waitFor(() =>
      expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}/instruire`)
    );
    await waitFor(() =>
      expect(screen.queryByText('Reprezentantul legal a fost salvat.')).toBeNull()
    );
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByTestId('way-back-return'));
    await waitFor(() =>
      expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}/documente-ssm`)
    );
    expect(await screen.findByTestId('generate-documents-dialog')).toBeTruthy();
    expect(currentWayBack('user-one')).toBeNull();
    expect(screen.queryByTestId('way-back-bar')).toBeNull();
  });

  it('does not treat two gaps on the same risk evaluation hash as a different next target', async () => {
    mockApi({
      readiness: {
        ready: false,
        missing: ['risk_evaluations.measures', 'risk_evaluations.plan'],
        incompleteRiskEvaluations: [
          {
            evaluationId,
            kind: 'job_position',
            jobPositionId,
            name: 'Barista',
            missing: ['measures', 'plan'],
          },
        ],
        waitingDocuments: [],
      },
    });
    startWayBack({
      userId: 'user-one',
      clientId,
      to: 'documents',
      currentKey: `${evaluationId}:measures`,
    });
    mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/posturi/${jobPositionId}/fisa-de-evaluare#factors`
    );

    const bar = await screen.findByTestId('way-back-bar');
    await waitFor(() =>
      expect(within(bar).getByTestId('way-back-remaining').textContent).toBe('2 de completat')
    );
    expect(within(bar).queryByTestId('way-back-next')).toBeNull();
  });

  it('excludes already-generated waiting documents from the bar count even after reload', async () => {
    mockApi({
      readiness: {
        ready: true,
        missing: [],
        incompleteRiskEvaluations: [],
        waitingDocuments: [{ typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] }],
      },
      documents: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          clientId,
          typeKey: 'risk_zones_record',
          title: 'Evidența zonelor',
          decisionNumber: null,
          period: null,
          editable: true,
          draft: null,
          issued: {
            id: '22222222-2222-4222-8222-222222222222',
            revision: 1,
            status: 'issued',
            issueDate: '2026-01-19',
            dataChanged: false,
            editedAt: null,
            issuedAt: '2026-01-19T10:00:00+00:00',
            hasPdf: true,
            hasSignedCopy: false,
            receivedCopy: null,
            templateVersion: null,
            annexes: [],
            createdAt: '2026-01-19T10:00:00+00:00',
          },
        },
      ],
    });
    startWayBack({ userId: 'user-one', clientId, to: 'documents' });
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/detalii`);

    const bar = await screen.findByTestId('way-back-bar');
    await waitFor(() =>
      expect(within(bar).getByTestId('way-back-remaining').textContent).toBe('Gata de generat')
    );
  });

  it('keeps the trip intact if navigation is cancelled by an unsaved-changes blocker', async () => {
    mockApi();
    startWayBack({
      userId: 'user-one',
      clientId,
      to: 'documents',
      currentKey: 'client.representativeRole',
    });
    const runtime = mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/detalii`);
    const user = userEvent.setup();

    const bar = await screen.findByTestId('way-back-bar');
    await waitFor(() => expect(within(bar).getByTestId('way-back-next')).toBeTruthy());

    // Simulate a route blocker cancelling both return and next navigation.
    const unblock = runtime.router.history.block({
      blockerFn: () => true,
      enableBeforeUnload: false,
    });
    await user.click(within(bar).getByTestId('way-back-next'));
    expect(currentWayBack('user-one')?.currentKey).toBe('client.representativeRole');
    expect(screen.getByTestId('way-back-bar')).toBeTruthy();

    await user.click(within(bar).getByTestId('way-back-return'));
    expect(currentWayBack('user-one')).not.toBeNull();
    expect(screen.getByTestId('way-back-bar')).toBeTruthy();
    unblock();
  });

  it('can be dismissed with X and stays gone', async () => {
    mockApi();
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-ssm`);
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const dialog = await screen.findByTestId('generate-documents-dialog');
    await user.click((await within(dialog).findAllByTestId('generate-missing-row'))[0]!);

    const bar = await screen.findByTestId('way-back-bar');
    await user.click(within(bar).getByTestId('way-back-dismiss'));

    expect(screen.queryByTestId('way-back-bar')).toBeNull();
    expect(currentWayBack('user-one')).toBeNull();
  });

  it('updates readiness live when saving a workplace during a way-back trip without a duplicate toast button', async () => {
    mockApi({
      readiness: {
        ready: true,
        missing: [],
        incompleteRiskEvaluations: [],
        waitingDocuments: [
          { typeKey: 'risk_factor_sheets', missing: ['risk_factor_sheets.workplaces'] },
        ],
      },
    });
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-ssm`);
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const generateDialog = await screen.findByTestId('generate-documents-dialog');
    await user.click(await within(generateDialog).findByTestId('generate-waiting-row'));

    const dialog = await screen.findByTestId('workplace-dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Salvează' }));

    expect(await screen.findByText('Punctul de lucru a fost salvat.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Înapoi la generare' })).toBeNull();
    const bar = await screen.findByTestId('way-back-bar');
    await waitFor(() =>
      expect(within(bar).getByTestId('way-back-remaining').textContent).toBe('Gata de generat')
    );
  });

  it('clears the setup guide on wide and narrow desktop/phone and tracks live bar top clearance', async () => {
    const originalInnerHeight = window.innerHeight;
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query === '(width >= 64rem)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
    try {
      mockApi();
      startWayBack({ userId: 'user-one', clientId, to: 'documents' });
      mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/detalii`);

      const bar = await screen.findByTestId('way-back-bar');
      const card = within(bar).getByTestId('way-back-bar-card');
      expect(bar.getAttribute('data-guide-offset')).toBeNull();

      // Wide desktop (>= 1024px): reserves right space for setup guide.
      act(() => setGuideFootprint({ view: 'collapsed', phone: false }));
      expect(bar.getAttribute('data-guide-offset')).toBe('desktop');
      expect(bar.style.paddingRight).toBe(`${guideDesktopClearance('collapsed')}px`);

      act(() => setGuideFootprint({ view: 'expanded', phone: false }));
      expect(bar.style.paddingRight).toBe(`${guideDesktopClearance('expanded')}px`);

      // Phone collapsed guide: lifts the bar above the docked phone guide.
      act(() => setGuideFootprint({ view: 'collapsed', phone: true }));
      expect(bar.getAttribute('data-guide-offset')).toBe('phone');
      expect(bar.style.bottom).toBe(guidePhoneBarClearance);

      // Live measurement: tracks sticky lift at page end and wrapped bar height on scroll/resize.
      let rect = { top: 812, height: 56 };
      vi.spyOn(card, 'getBoundingClientRect').mockImplementation(
        () =>
          ({
            top: rect.top,
            bottom: rect.top + rect.height,
            height: rect.height,
            left: 0,
            right: 1100,
            width: 1100,
            x: 0,
            y: rect.top,
            toJSON: () => ({}),
          }) as DOMRect
      );

      act(() => {
        window.dispatchEvent(new Event('scroll'));
      });
      await waitFor(() => expect(getWayBackBarClearance()).toBe(100));

      // Page end: sticky bar rises above the footer.
      rect = { top: 775, height: 56 };
      act(() => {
        window.dispatchEvent(new Event('scroll'));
      });
      await waitFor(() => expect(getWayBackBarClearance()).toBe(137));

      // Wrapped taller bar at 1024px page end.
      rect = { top: 730, height: 101 };
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });
      await waitFor(() => expect(getWayBackBarClearance()).toBe(182));

      expect(combineToasterOffset(null, 137)).toEqual({
        offset: { bottom: '137px' },
        mobileOffset: { bottom: '137px' },
      });
      expect(combineToasterOffset({ view: 'expanded', phone: false }, 182)).toEqual({
        offset: { right: guideDesktopClearance('expanded'), bottom: '182px' },
        mobileOffset: { bottom: '182px' },
      });
      expect(combineToasterOffset({ view: 'collapsed', phone: true }, 294)).toEqual({
        offset: { bottom: `max(294px, ${guidePhoneBarClearance})` },
        mobileOffset: { bottom: `max(294px, ${guidePhoneBarClearance})` },
      });
    } finally {
      Object.defineProperty(window, 'innerHeight', {
        value: originalInnerHeight,
        configurable: true,
      });
    }
  });

  it('re-measures clearance when the parent content column resizes without scroll or resize events', async () => {
    const originalResizeObserver = globalThis.ResizeObserver;
    const originalInnerHeight = window.innerHeight;
    const observers: { callback: ResizeObserverCallback; targets: Element[] }[] = [];
    class FakeResizeObserver implements ResizeObserver {
      private entry: { callback: ResizeObserverCallback; targets: Element[] };
      constructor(callback: ResizeObserverCallback) {
        this.entry = { callback, targets: [] };
        observers.push(this.entry);
      }
      observe(target: Element) {
        this.entry.targets.push(target);
      }
      unobserve() {}
      disconnect() {
        this.entry.targets = [];
      }
    }
    globalThis.ResizeObserver = FakeResizeObserver;
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
    try {
      mockApi();
      startWayBack({ userId: 'user-one', clientId, to: 'documents' });
      mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/detalii`);

      const bar = await screen.findByTestId('way-back-bar');
      const card = within(bar).getByTestId('way-back-bar-card');
      const column = bar.parentElement!;
      const columnObserver = observers.find((each) => each.targets.includes(column));
      expect(columnObserver).toBeDefined();

      // Simulate navigating to a shorter page where the bar rises above the footer at scroll 0.
      vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({
        top: 760,
        bottom: 816,
        height: 56,
        left: 0,
        right: 1100,
        width: 1100,
        x: 0,
        y: 760,
        toJSON: () => ({}),
      } as DOMRect);

      act(() => {
        columnObserver!.callback([], {} as ResizeObserver);
      });
      await waitFor(() => expect(getWayBackBarClearance()).toBe(152));
    } finally {
      globalThis.ResizeObserver = originalResizeObserver;
      Object.defineProperty(window, 'innerHeight', {
        value: originalInnerHeight,
        configurable: true,
      });
    }
  });

  it('avoids cramped right reserve for the desktop setup guide below 1024px', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );
    mockApi();
    startWayBack({ userId: 'user-one', clientId, to: 'documents' });
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/detalii`);

    const bar = await screen.findByTestId('way-back-bar');
    act(() => setGuideFootprint({ view: 'collapsed', phone: false }));
    expect(bar.getAttribute('data-guide-offset')).toBe('phone');
    expect(bar.style.paddingRight).toBe('');
    expect(bar.style.bottom).toBe(guidePhoneBarClearance);

    act(() => setGuideFootprint({ view: 'expanded', phone: false }));
    expect(bar.getAttribute('data-guide-offset')).toBeNull();
    expect(bar.style.paddingRight).toBe('');
  });

  it('does not loop onto a second missing row that shares the same focus target', async () => {
    mockApi({
      readiness: {
        ready: false,
        missing: ['provider.fireSafetyTechnician', 'provider.fireSafetyTechnicianCertificate'],
        incompleteRiskEvaluations: [],
        waitingDocuments: [],
      },
    });
    startWayBack({
      userId: 'user-one',
      clientId,
      to: 'fire-safety-documents',
      currentKey: 'provider.fireSafetyTechnician',
    });
    mountApp(authFixture(makeSession()).client, '/organizatie/abilitari');

    const bar = await screen.findByTestId('way-back-bar');
    await waitFor(() =>
      expect(within(bar).getByTestId('way-back-remaining').textContent).toBe('2 de completat')
    );
    expect(within(bar).queryByTestId('way-back-next')).toBeNull();
  });

  it('uses a trip-accurate aria-label and refreshes remaining count after archiving a workplace', async () => {
    const branchId = '55555555-5555-4555-8555-555555555555';
    mockApi({
      readiness: {
        ready: false,
        missing: ['fire.workplaces'],
        incompleteRiskEvaluations: [],
        waitingDocuments: [],
      },
      workplaces: [
        workplaceListItem({ isRegisteredOffice: true, name: 'Sediu' }),
        workplaceListItem({ id: branchId, isRegisteredOffice: false, name: 'Depozit Sud' }),
      ],
    });
    startWayBack({ userId: 'user-one', clientId, to: 'client-contract' });
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/detalii`);

    const contractBar = await screen.findByTestId('way-back-bar');
    expect(contractBar.getAttribute('aria-label')).toBe('Revenire la contract');

    act(() => startWayBack({ userId: 'user-one', clientId, to: 'fire-safety-documents' }));
    const bar = await screen.findByTestId('way-back-bar');
    expect(bar.getAttribute('aria-label')).toBe('Revenire la documentație');
    await waitFor(() =>
      expect(within(bar).getByTestId('way-back-remaining').textContent).toBe('1 de completat')
    );

    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Acțiuni pentru Depozit Sud' }));
    await user.click(await screen.findByTestId('workplace-archive'));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Arhivează' }));

    await waitFor(() =>
      expect(within(bar).getByTestId('way-back-remaining').textContent).toBe('Gata de generat')
    );
  });
});
