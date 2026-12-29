import { documentTypeKeys } from '@ssm-usor/contracts';
import { toast } from '@ssm-usor/ui/lib/toast';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  FireEquipmentListResponse,
  FireInstallationListResponse,
  ImportListResponse,
  MeResponseMembershipRole,
} from '@/api/generated/api';
import { fetchMock, installFetchMock, mockApi as mockRoutes } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord, meRecord, meResponse } from '@/test/records';

vi.mock('./document-editor', () => import('@/test/fake-document-editor'));

const sampleClient = clientRecord({
  tradeRegisterNumber: 'J40/1234/2019',
  addressLine: 'Calea Victoriei 122A',
});

const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const revision = (overrides: Record<string, unknown> = {}) => ({
  id: '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d',
  revision: 1,
  status: 'draft',
  issueDate: '2026-01-19',
  dataChanged: false,
  editedAt: null,
  issuedAt: null,
  hasPdf: false,
  hasSignedCopy: false,
  receivedCopy: null,
  annexes: [] as unknown[],
  createdAt: '2026-09-19T10:00:00+00:00',
  ...overrides,
});

const documentDetails = {
  legalRepresentativeName: 'Maria Popescu',
  legalRepresentativeRole: null,
  periodicTrainingMinutes: 120,
  administrativeTrainingIntervalMonths: 6,
  administrativeTrainingNotApplicable: false,
  workerTrainingIntervalMonths: 3,
  workerTrainingNotApplicable: false,
  trainingFirstMonth: 2,
  trainingDayFrom: 2,
  trainingDayTo: 7,
};

const firstAidId = '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f';
const firstAid = {
  id: firstAidId,
  clientId,
  typeKey: 'decision_first_aid',
  title: 'Decizia privind responsabilii cu primul ajutor',
  decisionNumber: 5,
  editable: true,
  draft: revision() as ReturnType<typeof revision> | null,
  issued: null as ReturnType<typeof revision> | null,
};
const report = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  clientId,
  typeKey: 'control_report',
  title: 'Referat de control',
  decisionNumber: null,
  editable: true,
  draft: revision({ id: '1b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d' }),
  issued: null,
};

type Route = (init: RequestInit | undefined) => Response;

function mockApi({
  client = sampleClient,
  role = 'owner' as MeResponseMembershipRole,
  items = [] as unknown[],
  lastGeneration = null as { issueDate: string } | null,
  firstDecisionNumber = null as number | null,
  notApplicable = [] as string[],
  readiness = { ready: true, missing: [] as string[] } as {
    ready: boolean;
    missing: string[];
    hints?: string[];
    currentEmployeeCount?: number;
    workersRepresentativeClash?: { representativeName: string; legalRepresentativeName: string };
    undecidedJobPositions?: { id: string; name: string; undecided: string[] }[];
    incompleteRiskEvaluations?: {
      evaluationId: string | null;
      kind: string;
      jobPositionId: string | null;
      name: string;
      missing: string[];
    }[];
    waitingDocuments?: { typeKey: string; missing: string[] }[];
    unansweredRiskSheets?: Record<'positions' | 'workplaces', { id: string; name: string }[]>;
  },
  riskZones = {
    state: 'undecided',
    zones: [] as unknown[],
    factors: [] as unknown[],
    suggestions: [] as unknown[],
    ignoredSuggestions: [] as unknown[],
  },
  currentEmployeeCount = 6,
  generate = (() =>
    Response.json({ created: [firstAid, report], skipped: [] }, { status: 201 })) as Route,
  action = (() => Response.json({ document: firstAid })) as Route,
  archive = (() =>
    new Response('PK', {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="VELOCE CAFE SRL - documentatia SSM.zip"; filename*=UTF-8''${encodeURIComponent('VELOCE CAFE SRL - documentația SSM - Word.zip')}`,
      },
    })) as Route,
  behind = [] as unknown[],
} = {}) {
  mockRoutes(
    (init, { pathname, search }) => {
      const method = init?.method ?? 'GET';
      if (pathname === `/clients/${clientId}`) return Response.json({ client });
      if (pathname === `/clients/${clientId}/fire-equipment`) {
        return Response.json({ items: [] } satisfies FireEquipmentListResponse);
      }
      if (pathname === `/clients/${clientId}/fire-installations`) {
        return Response.json({ items: [] } satisfies FireInstallationListResponse);
      }
      if (`${pathname}${search}` === `/imports?clientId=${clientId}&kind=client&status=confirmed`) {
        return Response.json({ items: [] } satisfies ImportListResponse);
      }
      if (pathname === '/documents/behind') return Response.json({ items: behind });
      if (pathname === `/clients/${clientId}/documents`) {
        return Response.json({
          items,
          lastGeneration,
          firstDecisionNumber,
          notApplicable,
          currentEmployeeCount,
        });
      }
      if (pathname === `/clients/${clientId}/documents/jobs/current`) {
        return Response.json({ job: null });
      }
      if (pathname === `/clients/${clientId}/documents/readiness`) {
        return Response.json({
          currentEmployeeCount,
          hints: [],
          workersRepresentativeClash: null,
          undecidedJobPositions: [],
          incompleteRiskEvaluations: [],
          waitingDocuments: [],
          ...readiness,
        });
      }
      if (pathname === `/clients/${clientId}/risk-zones`) {
        return Response.json(riskZones);
      }
      if (pathname === `/clients/${clientId}/sensitive-groups-state`) {
        readiness = { ready: true, missing: [] };
        return Response.json({ state: 'none' });
      }
      if (pathname === `/clients/${clientId}/risk-zones-state`) {
        readiness = { ...readiness, waitingDocuments: [] };
        return Response.json({
          state: 'none',
          zones: [],
          factors: [],
          suggestions: [],
          ignoredSuggestions: [],
        });
      }
      if (pathname === `/clients/${clientId}/document-details`) {
        return Response.json({ documentDetails });
      }
      if (pathname === `/clients/${clientId}/workplaces`) return Response.json({ items: [] });
      if (pathname === `/clients/${clientId}/responsible-persons`)
        return Response.json({ items: [] });
      if (pathname === `/clients/${clientId}/job-positions`) return Response.json({ items: [] });
      if (pathname === `/clients/${clientId}/documents/generate`) return generate(init);
      if (pathname === `/clients/${clientId}/documents/archive`) return archive(init);
      if (pathname.endsWith('/download')) {
        return Response.json({
          url: 'https://files.example.test/signed',
          fileName: 'Decizia privind responsabilii cu primul ajutor - rev. 1.docx',
          expiresInSeconds: 60,
        });
      }
      if (pathname === '/signed') return new Response(new Uint8Array([80, 75, 3, 4]));
      if (pathname.startsWith(`/documents/${firstAidId}/`)) {
        if (method !== 'DELETE') return action(init);
        items = items.filter((item) => item !== firstAid);
        return new Response(null, { status: 204 });
      }
    },
    {
      me: meRecord({
        profile: { ...meResponse.profile, fullName: 'Ana Ionescu' },
        membership: {
          organization: { ...meResponse.membership.organization, name: 'Safety' },
          role,
        },
      }),
    }
  );
}

const requests = (suffix: string, method: string) =>
  fetchMock.mock.calls.filter(
    ([input, init]) =>
      new URL(String(input)).pathname.endsWith(suffix) && (init?.method ?? 'GET') === method
  );

const mount = () =>
  mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-ssm`);

const folderOf = async (number: string) =>
  (await screen.findAllByTestId('pack-folder')).find(
    (entry) => entry.firstElementChild?.textContent === number
  )!;

async function showFolders() {
  const open = screen.queryByTestId('pack-section');
  if (open) await userEvent.click(within(open).getByTestId('pack-all-sections'));
}

async function openSection(user: ReturnType<typeof userEvent.setup>, number: string) {
  const open = screen.queryByTestId('pack-section');
  if (open && within(open).getByTestId('section-number').textContent === number) return;
  await showFolders();
  await user.click(await folderOf(number));
  await waitFor(() =>
    expect(
      within(screen.getByTestId('pack-section')).getByTestId('section-number').textContent
    ).toBe(number)
  );
}

const summaryOf = async (number: string) => {
  await showFolders();
  return [
    ...(await folderOf(number)).querySelector('[data-testid="pack-section-caption"]')!.children,
  ]
    .map((part) => part.textContent)
    .join(' · ');
};

async function openMenu(user: ReturnType<typeof userEvent.setup>, title: string, section = '1') {
  await openSection(user, section);
  const row = (await screen.findAllByTestId('document-row')).find((item) =>
    item.textContent?.includes(title)
  )!;
  await user.click(within(row).getByTestId('document-actions'));
  return row;
}

afterEach(() => {
  vi.restoreAllMocks();
});

installFetchMock();

describe('client documents', () => {
  const waitingDocuments = [
    { typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] },
    { typeKey: 'risk_factor_sheets', missing: ['client.address', 'client.phone'] },
  ];

  it('counts only core gaps and starts with the first field a specialist can edit', async () => {
    mockApi({
      role: 'specialist',
      readiness: {
        ready: false,
        missing: ['provider.legalName', 'client.representativeRole', 'responsible.first_aid'],
        waitingDocuments,
      },
    });
    mount();
    const user = userEvent.setup();
    const strip = await screen.findByTestId('document-readiness');
    expect(strip.textContent).toContain('3 de completat pentru setul de bază');
    expect(strip.textContent).toContain('Firmă și puncte de lucru (1)');
    expect(screen.getByTestId('documents-generate').dataset.variant).toBe('bordered');
    const start = within(strip).getByRole('link', { name: 'Începe completarea' });
    expect(start.dataset.variant).toBe('default');
    await user.click(start);
    expect(await screen.findByTestId('details-representative-role')).toBeTruthy();
    expect(await screen.findByTestId('way-back-next')).toBeTruthy();
    expect(JSON.parse(sessionStorage.getItem('ssm-usor:way-back')!)).toMatchObject({
      to: 'documents',
      currentKey: 'client.representativeRole',
      clientId,
    });
  });

  it('opens the full list for admin-only data without offering an unreachable first step', async () => {
    mockApi({ role: 'specialist', readiness: { ready: false, missing: ['provider.legalName'] } });
    mount();
    const strip = await screen.findByTestId('document-readiness');
    expect(strip.textContent).toContain('1 de completat pentru setul de bază');
    expect(within(strip).queryByRole('link')).toBeNull();
    expect(screen.getByTestId('documents-generate').dataset.variant).toBe('default');
    await userEvent.click(within(strip).getByRole('button', { name: 'Vezi lista' }));
    expect(await screen.findByTestId('generate-missing-copy')).toBeTruthy();
  });

  it('marks only waiting folders and isolates each document’s gaps and actions', async () => {
    mockApi({ readiness: { ready: true, missing: [], waitingDocuments } });
    mount();
    const user = userEvent.setup();
    await screen.findByText('9.2 așteaptă zonele cu risc');
    expect(screen.queryByTestId('document-readiness')).toBeNull();
    expect(screen.getByTestId('documents-generate').dataset.variant).toBe('default');
    expect(await summaryOf('14')).toBe('Așteaptă 2 de completat');
    expect(
      screen
        .getAllByTestId('pack-folder')
        .filter((tile) => tile.querySelector('[data-status="waiting"]'))
    ).toEqual([await folderOf('9'), await folderOf('14')]);
    await openSection(user, '14');
    expect(screen.getAllByTestId('folder-waiting-row').map((row) => row.textContent)).toEqual([
      expect.stringContaining('Adresa sediului'),
      expect.stringContaining('Telefonul persoanei de contact'),
    ]);
    expect(screen.queryByTestId('risk-zones-none-inline')).toBeNull();
    await openSection(user, '9');
    expect(screen.getByTestId('folder-waiting-row').getAttribute('href')).toBe(
      `/clienti/${clientId}/posturi#risk-zones`
    );
    expect(screen.getByText('Așteaptă date')).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: 'Nu există zone' }));
    await waitFor(() => expect(screen.queryByTestId('folder-waiting')).toBeNull());
    expect(requests('/risk-zones-state', 'PUT')).toHaveLength(1);
  });

  it('returns from a waiting field to generation for the same client', async () => {
    mockApi({ role: 'specialist', readiness: { ready: true, missing: [], waitingDocuments } });
    const runtime = mount();
    const user = userEvent.setup();
    await openSection(user, '14');
    await user.click((await screen.findAllByTestId('folder-waiting-row'))[0]!);
    await user.click(await screen.findByTestId('way-back-return'));
    expect(await screen.findByTestId('generate-documents-dialog')).toBeTruthy();
    expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}/documente-ssm`);
  });

  it('keeps the zone link without the declaration when suggestions await review', async () => {
    mockApi({
      readiness: { ready: false, missing: ['client.representativeRole'], waitingDocuments },
      riskZones: {
        state: 'undecided',
        zones: [],
        factors: [],
        suggestions: [{ name: 'Tablou electric' }],
        ignoredSuggestions: [],
      },
    });
    mount();
    await screen.findByTestId('document-readiness');
    await openSection(userEvent.setup(), '9');
    expect(screen.queryByTestId('document-readiness')).toBeNull();
    expect(screen.getByTestId('folder-waiting-row')).toBeTruthy();
    expect(screen.queryByTestId('risk-zones-none-inline')).toBeNull();
  });

  it('keeps issued progress alongside the waiting cue and omits generated sheets', async () => {
    mockApi({
      items: [
        {
          ...report,
          typeKey: 'risk_assessment',
          draft: null,
          issued: revision({ status: 'issued' }),
        },
        { ...firstAid, typeKey: 'risk_factor_sheets' },
      ],
      readiness: { ready: true, missing: [], waitingDocuments },
    });
    mount();
    await screen.findByText('9.2 așteaptă zonele cu risc');
    expect(await summaryOf('9')).toBe('1 emis · 9.2 așteaptă zonele cu risc');
    expect(screen.getByText('1 emis').className).not.toContain('text-warning-foreground');
    expect(await summaryOf('14')).toBe('Ciornă');
    expect(screen.queryByTestId('document-readiness')).toBeNull();
  });

  it('skips readiness for archived clients even when their pack has gaps', async () => {
    mockApi({
      client: { ...sampleClient, archivedAt: '2026-09-18T10:00:00+00:00' },
      items: [firstAid],
      readiness: { ready: false, missing: ['client.phone'], waitingDocuments },
    });
    mount();
    expect(await summaryOf('9')).toBe('Negenerate');
    expect(screen.queryByTestId('document-readiness')).toBeNull();
    await openSection(userEvent.setup(), '9');
    expect(screen.queryByTestId('folder-waiting')).toBeNull();
    expect(requests('/documents/readiness', 'GET')).toHaveLength(0);
  });

  it('is a section of the client, after the data the documents print', async () => {
    mockApi();
    mount();

    expect(await screen.findByTestId('documents-page')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Documentație SSM');
    expect(screen.getAllByTestId('client-section-next')[0]!.textContent).toBe('Documentație SU');
    expect(await screen.findByTestId('documents-empty')).toBeTruthy();
    expect(screen.queryByTestId('document-readiness')).toBeNull();
    expect(screen.getByTestId('documents-generate').textContent).toContain(
      'Generează documentația'
    );
  });

  it('lists what is missing as rows, by place, each leading to its field', async () => {
    mockApi({
      role: 'specialist',
      readiness: {
        ready: false,
        missing: [
          'provider.legalName',
          'specialist.professionalTitle',
          'client.representativeRole',
          'responsible.first_aid',
        ],
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId('generate-missing-count')).textContent).toBe(
      '4 date de completat'
    );
    const places = screen.getAllByTestId('generate-missing-place');
    expect(places.map((place) => within(place).getByRole('heading').textContent)).toEqual([
      'Datele organizației',
      'Profilul tău',
      'Firmă și puncte de lucru',
      'Program de instruire și responsabili',
    ]);
    const rows = screen.getAllByTestId('generate-missing-row');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Denumirea legală',
      'Titlul profesionalApare lângă numele tău în documente.',
      'Funcția reprezentantului legal',
      'Prim ajutorNicio persoană responsabilă nu are încă acest rol.',
    ]);
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      null,
      `/clienti/${clientId}/documente-ssm?setari=profil&camp=professional-title`,
      `/clienti/${clientId}/detalii?focus=legal-representative-role`,
      `/clienti/${clientId}/instruire?focus=first-aid`,
    ]);
    expect(places[0]!.textContent).toContain('Le completează un admin al organizației.');
    expect(screen.queryByTestId('generate-submit')).toBeNull();
  });

  it('does not show the old missing list while asking again on reopening', async () => {
    mockApi({ readiness: { ready: false, missing: ['responsible.first_aid'] } });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('documents-generate'));
    await screen.findByTestId('generate-missing-place');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('generate-documents-dialog')).toBeNull());

    const answer = fetchMock.getMockImplementation()!;
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    fetchMock.mockImplementation(async (input, init) => {
      if (new URL(String(input)).pathname !== `/clients/${clientId}/documents/readiness`) {
        return answer(input, init);
      }
      await held;
      return Response.json({
        currentEmployeeCount: 6,
        ready: true,
        missing: [],
        hints: [],
        workersRepresentativeClash: null,
        undecidedJobPositions: [],
      });
    });
    await user.click(screen.getByTestId('documents-generate'));
    await screen.findByTestId('generate-documents-dialog');
    expect(screen.queryByTestId('generate-missing-place')).toBeNull();
    release();
    await screen.findByTestId('generate-submit');
    expect(screen.queryByTestId('generate-missing-place')).toBeNull();
  });

  it('stays open while the documents are being generated', async () => {
    mockApi();
    const answer = fetchMock.getMockImplementation()!;
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    fetchMock.mockImplementation(async (input, init) => {
      if (new URL(String(input)).pathname === `/clients/${clientId}/documents/generate`) {
        await held;
      }
      return answer(input, init);
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('documents-generate'));
    await user.click(await screen.findByTestId('generate-submit'));
    await waitFor(() =>
      expect(screen.getByTestId('generate-submit').textContent).toBe('Se generează…')
    );
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('generate-documents-dialog')).toBeTruthy();
    release();
    await waitFor(() => expect(screen.queryByTestId('generate-documents-dialog')).toBeNull());
  });

  it('hints at the missing risk evaluator, with the way to the authorizations for an owner', async () => {
    mockApi({ readiness: { ready: true, missing: [], hints: ['provider.riskEvaluator'] } });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const hint = await screen.findByTestId('generate-evaluator-hint');
    expect(hint.textContent).toContain('te numesc pe tine coordonator');
    expect(within(hint).getByRole('link').getAttribute('href')).toBe(
      '/organizatie/abilitari?focus=risk-evaluator'
    );
    expect(screen.getByTestId('generate-submit')).toBeTruthy();
  });

  it('tells a specialist that the owner fills in the risk evaluator', async () => {
    mockApi({
      role: 'specialist',
      readiness: { ready: true, missing: [], hints: ['provider.riskEvaluator'] },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const hint = await screen.findByTestId('generate-evaluator-hint');
    expect(within(hint).queryByRole('link')).toBeNull();
    expect(hint.textContent).toContain('Un admin al organizației poate completa evaluatorul');
  });

  it('says the special part of ionizing radiation is filled in by hand', async () => {
    mockApi({
      readiness: { ready: true, missing: [], hints: ['risk_factor_sheets.ionizing_radiation'] },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const hint = await screen.findByTestId('generate-ionizing-hint');
    expect(hint.textContent).toContain('din evidența dozimetrică individuală a lucrătorului');
    expect(screen.queryByTestId('generate-evaluator-hint')).toBeNull();
  });

  it('says the record of risk zones waits for them, and generates the rest of the set', async () => {
    const waitingDocuments = [{ typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] }];
    mockApi({ readiness: { ready: true, missing: [], waitingDocuments } });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const waiting = await screen.findByTestId('generate-waiting');
    expect(waiting.textContent).toContain(
      '9.2 Evidența zonelor cu risc ridicat și specific se generează după ce completezi'
    );
    const [row] = within(waiting).getAllByTestId('generate-waiting-row');
    expect(row!.textContent).toContain('Zonele cu risc ridicat și specific');
    expect(row!.getAttribute('href')).toBe(`/clienti/${clientId}/posturi#risk-zones`);
    expect(screen.getByTestId('generate-submit')).toBeTruthy();
  });

  it('names the posts whose answers document 14 waits for', async () => {
    mockApi({
      readiness: {
        ready: true,
        missing: [],
        waitingDocuments: [
          { typeKey: 'risk_factor_sheets', missing: ['risk_factor_sheets.positions'] },
        ],
        unansweredRiskSheets: { positions: [{ id: 'p-sudor', name: 'Sudor' }], workplaces: [] },
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const row = within(await screen.findByTestId('generate-waiting')).getByTestId(
      'generate-waiting-row'
    );
    expect(row.textContent).toContain('Sudor · fișa pentru medicina muncii');
    expect(row.getAttribute('href')).toBe(`/clienti/${clientId}/posturi/p-sudor#risk-factor-sheet`);
  });

  it("names the client's address and phone, which the header of document 14 prints", async () => {
    mockApi({
      readiness: {
        ready: true,
        missing: [],
        waitingDocuments: [
          { typeKey: 'risk_factor_sheets', missing: ['client.address', 'client.phone'] },
        ],
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const rows = within(await screen.findByTestId('generate-waiting')).getAllByTestId(
      'generate-waiting-row'
    );
    expect(rows.map((row) => [row.textContent, row.getAttribute('href')])).toEqual([
      [
        expect.stringContaining('Adresa sediului'),
        `/clienti/${clientId}/detalii?focus=company-address`,
      ],
      [
        expect.stringContaining('Telefonul persoanei de contact'),
        `/clienti/${clientId}/detalii?focus=contact-phone`,
      ],
    ]);
  });

  it('says nothing of a waiting record of risk zones that the client already has', async () => {
    mockApi({
      items: [{ ...report, typeKey: 'risk_zones_record', title: 'Evidența zonelor' }],
      readiness: {
        ready: true,
        missing: [],
        waitingDocuments: [{ typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] }],
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    await screen.findByTestId('generate-submit');
    expect(screen.queryByTestId('generate-waiting')).toBeNull();
  });

  it('does not hint once the organization has named its risk evaluator', async () => {
    mockApi({ readiness: { ready: true, missing: [], hints: [] } });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    await screen.findByTestId('generate-submit');
    expect(screen.queryByTestId('generate-evaluator-hint')).toBeNull();
  });

  it('does not tell an owner to ask the owner', async () => {
    mockApi({ readiness: { ready: false, missing: ['provider.legalName'] } });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const [place] = await screen.findAllByTestId('generate-missing-place');
    expect(place!.textContent).toBe('Datele organizațieiDenumirea legală');
    expect(within(place!).getByRole('link').getAttribute('href')).toBe(
      '/organizatie/date-firma?focus=legal-name'
    );
  });

  it('names missing measures for zones already decided', async () => {
    mockApi({
      readiness: {
        ready: true,
        missing: [],
        waitingDocuments: [{ typeKey: 'risk_zones_record', missing: ['risk_zones.measures'] }],
      },
    });
    mount();
    expect(await screen.findByText('9.2 așteaptă măsuri pentru zonele cu risc')).toBeTruthy();
  });

  it('offers only close after resolving the last gap in a fully generated pack', async () => {
    mockApi({
      items: documentTypeKeys.map((typeKey) => ({ ...report, id: crypto.randomUUID(), typeKey })),
      readiness: {
        ready: false,
        missing: ['risk_evaluations.sensitive_groups'],
        incompleteRiskEvaluations: [
          {
            evaluationId: null,
            kind: 'sensitive_groups',
            jobPositionId: null,
            name: 'Grupuri sensibile',
            missing: ['factors'],
          },
        ],
      },
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Vezi lista' }));
    await user.click(await screen.findByTestId('sensitive-groups-none'));
    const dialog = within(screen.getByTestId('generate-documents-dialog'));
    await dialog.findByText('Toate documentele din acest set sunt deja generate.');
    expect(dialog.queryByTestId('generate-submit')).toBeNull();
    expect(dialog.queryByTestId('generate-issue-date')).toBeNull();
    expect(dialog.queryByTestId('generate-first-number')).toBeNull();
    await user.click(dialog.getByText('Închide', { selector: 'button' }));
    expect(requests('/documents/generate', 'POST')).toHaveLength(0);
  });

  it('has nothing to generate once every document the client needs exists', async () => {
    mockApi({
      items: documentTypeKeys
        .filter((typeKey) => typeKey !== 'decision_workers_representative')
        .map((typeKey) => ({ ...report, id: crypto.randomUUID(), typeKey })),
      notApplicable: ['decision_workers_representative'],
    });
    mount();
    await openSection(userEvent.setup(), '1');
    expect(await screen.findAllByTestId('document-row')).toHaveLength(5);
    expect(screen.queryByTestId('document-missing')).toBeNull();
    expect(await summaryOf('1')).toBe('0 din 5 emise');
    expect(screen.getByTestId('documents-archive')).toBeTruthy();
    expect(screen.queryByTestId('documents-generate')).toBeNull();
  });

  it('generates a complete set again from another first number once its decision drafts are deleted', async () => {
    mockApi({
      items: documentTypeKeys.map((typeKey) =>
        typeKey === firstAid.typeKey ? firstAid : { ...report, id: crypto.randomUUID(), typeKey }
      ),
    });
    mount();
    const user = userEvent.setup();
    await screen.findByTestId('documents-archive');
    expect(screen.queryByTestId('documents-generate')).toBeNull();

    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-delete-draft'));
    await user.click(await screen.findByTestId('document-confirm'));
    expect(await screen.findByTestId('document-missing')).toBeTruthy();
    await showFolders();
    await user.click(await screen.findByTestId('documents-generate'));
    expect(await screen.findByTestId('generate-first-number')).toBeTruthy();
  });

  it('offers no generation while the only document the client lacks waits for its risk zones', async () => {
    mockApi({
      items: documentTypeKeys
        .filter(
          (typeKey) =>
            typeKey !== 'decision_workers_representative' && typeKey !== 'risk_zones_record'
        )
        .map((typeKey) => ({ ...report, id: crypto.randomUUID(), typeKey })),
      notApplicable: ['decision_workers_representative'],
      readiness: {
        ready: true,
        missing: [],
        waitingDocuments: [{ typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] }],
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const waiting = await screen.findByTestId('generate-waiting');
    expect(waiting.textContent).toContain(
      '9.2 Evidența zonelor cu risc ridicat și specific se generează după ce completezi ce lipsește mai jos.'
    );
    expect(waiting.textContent).not.toContain('Celelalte documente');
    expect(screen.queryByTestId('generate-submit')).toBeNull();
    expect(screen.queryByTestId('generate-issue-date')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Renunță' })).toBeNull();
  });

  it('still names what the whole set lacks while the only document missing waits for its zones', async () => {
    mockApi({
      items: documentTypeKeys
        .filter(
          (typeKey) =>
            typeKey !== 'decision_workers_representative' && typeKey !== 'risk_zones_record'
        )
        .map((typeKey) => ({ ...report, id: crypto.randomUUID(), typeKey })),
      notApplicable: ['decision_workers_representative'],
      readiness: {
        ready: false,
        missing: ['responsible.first_aid'],
        waitingDocuments: [{ typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] }],
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    expect(await screen.findByTestId('generate-missing')).toBeTruthy();
    expect(await screen.findByTestId('generate-waiting')).toBeTruthy();
    expect(screen.queryByTestId('generate-submit')).toBeNull();
  });

  const sectionNumbers = async () =>
    (await screen.findAllByTestId('pack-folder')).map(
      (entry) => entry.firstElementChild?.textContent
    );

  it('leaves the annex on the electronic signature out for a client without participants', async () => {
    mockApi({ items: [report], notApplicable: ['signing_regulation_annex'] });
    mount();
    const numbers = await sectionNumbers();
    expect(numbers).toContain('12');
    expect(numbers).not.toContain('15');
  });

  it('lists the annex on the electronic signature for a client with participants', async () => {
    mockApi({ items: [report] });
    mount();
    expect(await sectionNumbers()).toContain('15');
    expect(await summaryOf('15')).toBe('Negenerat');
  });

  it.each([
    [
      6,
      '6 lucrători în lista clientului, așa că decizia privind reprezentanții lucrătorilor nu se generează',
    ],
    [
      12,
      '12 lucrători în lista clientului, așa că se generează și decizia privind reprezentanții lucrătorilor, cu cel puțin un reprezentant',
    ],
    [
      50,
      '50 de lucrători în lista clientului, așa că se generează și decizia privind reprezentanții lucrătorilor, cu cel puțin doi reprezentanți.',
    ],
    [
      120,
      '120 de lucrători în lista clientului, așa că se generează și decizia privind reprezentanții lucrătorilor, cu cel puțin trei reprezentanți.',
    ],
    [
      600,
      '600 de lucrători în lista clientului, așa că se generează și decizia privind reprezentanții lucrătorilor, cu cel puțin patru reprezentanți.',
    ],
  ])('says before generating what %i employees mean for decision 1.5', async (count, rule) => {
    mockApi({ currentEmployeeCount: count });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId('generate-headcount')).textContent).toContain(rule);
  });

  it('warns from 50 employees that the set leaves out what the law adds at that size', async () => {
    mockApi({ currentEmployeeCount: 50 });
    mount();
    await userEvent.setup().click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId('generate-from-fifty-workers')).textContent).toBe(
      'De la 50 de lucrători, legea cere în plus un lucrător desemnat sau un serviciu intern de prevenire și protecție și un comitet de securitate și sănătate în muncă (HG 1425/2006, art. 18 și 57). Aplicația nu generează încă aceste documente.'
    );
  });

  it('names the internal service above 250 employees', async () => {
    mockApi({ currentEmployeeCount: 251 });
    mount();
    await userEvent.setup().click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId('generate-from-fifty-workers')).textContent).toBe(
      'Peste 250 de lucrători, legea cere în plus un serviciu intern de prevenire și protecție și un comitet de securitate și sănătate în muncă (HG 1425/2006, art. 19 și 57). Aplicația nu generează încă aceste documente.'
    );
  });

  it('does not warn under 50 employees', async () => {
    mockApi({ currentEmployeeCount: 49 });
    mount();
    await userEvent.setup().click(await screen.findByTestId('documents-generate'));
    await screen.findByTestId('generate-headcount');
    expect(screen.queryByTestId('generate-from-fifty-workers')).toBeNull();
  });

  it('has a row per position and per section still undecided, each to that section', async () => {
    mockApi({
      readiness: {
        ready: false,
        missing: ['positions.equipment', 'positions.instructions'],
        undecidedJobPositions: [
          { id: 'p1', name: 'Zidar', undecided: ['equipment', 'instructions'] },
          { id: 'p2', name: 'Sudor', undecided: ['equipment'] },
        ],
      },
    });
    mount();
    await userEvent.setup().click(await screen.findByTestId('documents-generate'));
    const place = await screen.findByTestId('generate-missing-place');
    expect(within(place).getByRole('heading').textContent).toBe('Posturile de lucru');
    const rows = within(place).getAllByRole('link');
    expect(
      rows.map((row) => row.textContent?.split('·')[0]!.trim() + ' · ' + row.getAttribute('href'))
    ).toEqual([
      `Zidar · /clienti/${clientId}/posturi/p1#protective-equipment`,
      `Zidar · /clienti/${clientId}/posturi/p1#instructions`,
      `Sudor · /clienti/${clientId}/posturi/p2#protective-equipment`,
    ]);
    expect(screen.getByTestId('generate-missing-count').textContent).toBe('3 date de completat');
  });

  it('lets the sensitive groups be declared absent from the row that asks for them', async () => {
    mockApi({
      readiness: {
        ready: false,
        missing: ['risk_evaluations.sensitive_groups'],
        incompleteRiskEvaluations: [
          {
            evaluationId: null,
            kind: 'sensitive_groups',
            jobPositionId: null,
            name: 'Grupuri sensibile la riscuri specifice',
            missing: ['factors'],
          },
        ],
      },
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('documents-generate'));
    const row = await screen.findByTestId('generate-missing-row');
    expect(row.textContent).toBe(
      'Evaluarea grupurilor sensibileEvaluează-le sau declară că clientul nu are lucrători din grupurile sensibile.'
    );
    expect(row.getAttribute('href')).toBe(`/clienti/${clientId}/posturi#client-risk-evaluations`);
    const action = screen.getByTestId('generate-missing-row-action');
    await user.click(within(action).getByTestId('sensitive-groups-none'));
    await waitFor(() => expect(requests('/sensitive-groups-state', 'PUT')).toHaveLength(1));
    expect(JSON.parse(String(requests('/sensitive-groups-state', 'PUT')[0]![1]?.body))).toEqual({
      state: 'none',
    });
    expect(
      await screen.findByText('Am notat că clientul nu are lucrători din grupurile sensibile.')
    ).toBeTruthy();
    await screen.findByTestId('generate-submit');
    expect(screen.queryByTestId('generate-missing-row')).toBeNull();
  });

  it('shows the number of employees also while data is missing', async () => {
    mockApi({
      readiness: { ready: false, missing: ['responsible.workers_representative'] },
      currentEmployeeCount: 12,
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId('generate-headcount')).textContent).toContain('12 lucrători');
    expect((await screen.findByTestId('generate-missing-place')).textContent).toContain(
      'Reprezentantul lucrătorilorAles dintre lucrători.'
    );
  });

  it('says when decision 1.5 already exists instead of promising it again', async () => {
    mockApi({
      currentEmployeeCount: 12,
      items: [{ ...firstAid, typeKey: 'decision_workers_representative' }],
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('documents-generate'));
    const notice = (await screen.findByTestId('generate-headcount')).textContent;
    expect(notice).toContain('este nevoie de cel puțin un reprezentant al lucrătorilor');
    expect(notice).toContain('este deja generată');
    expect(notice).not.toContain('se generează și');
  });

  it("names the representative who has the legal representative's name", async () => {
    mockApi({
      readiness: {
        ready: false,
        missing: ['responsible.workers_representative_is_legal_representative'],
        workersRepresentativeClash: {
          representativeName: 'Talos Florin',
          legalRepresentativeName: 'Florin TALOȘ',
        },
      },
      currentEmployeeCount: 12,
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId('generate-missing-place')).textContent).toContain(
      '„Talos Florin” are același nume ca reprezentantul legal al clientului, „Florin TALOȘ”'
    );
  });

  it('leads from a row to its field, and back to the form from the toast of the save', async () => {
    mockApi({
      role: 'specialist',
      readiness: { ready: false, missing: ['client.representativeRole'] },
    });
    const runtime = mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    await user.click(await screen.findByTestId('generate-missing-row'));
    const role = await screen.findByTestId('details-representative-role');
    await waitFor(() => expect(document.activeElement).toBe(role));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
    expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}/detalii`);
    expect(screen.queryByTestId('generate-documents-dialog')).toBeNull();

    await user.type(role, 'Administrator');
    await user.click(screen.getByTestId('legal-representative-save'));
    expect(await screen.findByText('Reprezentantul legal a fost salvat.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Înapoi la generare' })).toBeNull();
    const asked = requests('/documents/readiness', 'GET').length;
    await user.click(screen.getByTestId('way-back-return'));
    expect(await screen.findByTestId('generate-documents-dialog')).toBeTruthy();
    await waitFor(() =>
      expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}/documente-ssm`)
    );
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
    await waitFor(() =>
      expect(requests('/documents/readiness', 'GET').length).toBeGreaterThan(asked)
    );
    expect(sessionStorage.getItem('ssm-usor:way-back')).toBeNull();
  });

  const saveRepresentative = async (path: string) => {
    const runtime = mountApp(authFixture(makeSession()).client, path);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('legal-representative-edit'));
    await user.type(await screen.findByTestId('details-representative-role'), 'Administrator');
    await user.click(screen.getByTestId('legal-representative-save'));
    await screen.findByText('Reprezentantul legal a fost salvat.');
    return runtime;
  };

  const wayBackOf = (overrides: Record<string, unknown> = {}) =>
    sessionStorage.setItem(
      'ssm-usor:way-back',
      JSON.stringify({
        userId: 'user-one',
        clientId,
        to: 'documents',
        startedAt: Date.now(),
        ...overrides,
      })
    );

  it('offers the way back only while the person came from the form', async () => {
    mockApi({ role: 'specialist' });
    await saveRepresentative(`/clienti/${clientId}/detalii`);
    expect(screen.queryByTestId('way-back-bar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Înapoi la generare' })).toBeNull();
  });

  it('stops offering the way back an hour after the row was followed', async () => {
    mockApi({ role: 'specialist' });
    wayBackOf({ startedAt: Date.now() - 61 * 60 * 1000 });
    await saveRepresentative(`/clienti/${clientId}/detalii`);
    expect(screen.queryByTestId('way-back-bar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Înapoi la generare' })).toBeNull();
  });

  it("forgets the way back when another company's pages are opened", async () => {
    mockApi({ role: 'specialist' });
    wayBackOf({ clientId: '7c9e6679-7425-40de-944b-e07fc1f90ae7' });
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/detalii`);
    await screen.findByTestId('client-details-page');
    await waitFor(() => expect(sessionStorage.getItem('ssm-usor:way-back')).toBeNull());
  });

  it('keeps a single return control in the bar and shows a plain save toast while the trip is on', async () => {
    mockApi({ role: 'specialist' });
    wayBackOf();
    const success = vi.spyOn(toast, 'success');
    await saveRepresentative(`/clienti/${clientId}/detalii`);
    expect(screen.getByTestId('way-back-return')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Înapoi la generare' })).toBeNull();
    expect(success).toHaveBeenCalledWith('Reprezentantul legal a fost salvat.', {
      id: 'way-back-saved',
      position: undefined,
    });
  });

  it('opens the form when the address asks for it, once', async () => {
    mockApi({ readiness: { ready: false, missing: ['responsible.first_aid'] } });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm?focus=generate`
    );
    expect(await screen.findByTestId('generate-documents-dialog')).toBeTruthy();
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
  });

  it('leads to the document the address names, in its open section, and points at it', async () => {
    mockApi({
      items: [firstAid, report],
      behind: [
        {
          typeKey: 'decision_first_aid',
          title: firstAid.title,
          newestVersion: { version: 4, kind: 'legal', note: null },
          pendingVersions: [{ version: 4, kind: 'legal', note: null, legalChanges: [] }],
          runningJobId: null,
          clients: [
            {
              documentId: firstAidId,
              clientId,
              clientName: sampleClient.legalName,
              version: 3,
              editedDraft: false,
              behindTemplate: true,
              instructionChanges: [],
            },
          ],
        },
      ],
    });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm?section=decisions&focus=decision_first_aid`
    );

    const row = await waitFor(() => {
      const element = document.getElementById('document-decision_first_aid');
      expect(element?.hasAttribute('data-pointed')).toBe(true);
      return element!;
    });
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toContain(row);
    expect(row.getAttribute('data-testid')).toBe('document-row');
    expect(row.textContent).toContain(firstAid.title);
    expect(await within(row).findByTestId('document-behind')).toBeTruthy();
    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({ section: 'decisions' })
    );
  });

  it('points to the document the address names in its folder, which leads back to all of them', async () => {
    mockApi({ items: [firstAid, report] });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm?section=decisions&focus=decision_first_aid`
    );
    const user = userEvent.setup();

    await waitFor(() =>
      expect(
        document.getElementById('document-decision_first_aid')?.hasAttribute('data-pointed')
      ).toBe(true)
    );
    expect(screen.queryByTestId('pack-folders')).toBeNull();
    expect(screen.queryByTestId('documents-archive')).toBeNull();

    await user.click(screen.getByTestId('pack-all-sections'));

    expect(await screen.findAllByTestId('pack-folder')).toHaveLength(15);
    expect(screen.queryByTestId('document-row')).toBeNull();
    expect(screen.getByTestId('documents-archive')).toBeTruthy();
    expect(runtime.router.state.location.search).toEqual({});
  });

  it('opens the section quietly when the document the address names is not there', async () => {
    mockApi({ items: [firstAid] });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm?section=control-report&focus=control_report`
    );

    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({ section: 'control-report' })
    );
    expect(screen.queryByTestId('document-row')).toBeNull();
    expect(document.querySelector('[data-pointed]')).toBeNull();
    expect(vi.mocked(Element.prototype.scrollIntoView)).not.toHaveBeenCalled();
  });

  it('asks no first number once the set has decisions, and keeps the date of the last generation', async () => {
    mockApi({
      items: [report],
      lastGeneration: { issueDate: '2026-01-19' },
      firstDecisionNumber: 3,
    });
    mount();
    const user = userEvent.setup();

    const open = await screen.findByTestId('documents-generate');
    expect(open.textContent).toContain('Generează documentele lipsă');
    await user.click(open);
    expect((await screen.findByTestId<HTMLInputElement>('generate-issue-date')).value).toBe(
      '19.01.2026'
    );
    expect(screen.queryByTestId('generate-first-number')).toBeNull();
    await user.click(screen.getByTestId('generate-submit'));

    expect(await screen.findByText('Au fost generate 2 documente.')).toBeTruthy();
    const [call] = requests('/documents/generate', 'POST');
    expect(JSON.parse(String(call![1]?.body))).toEqual({ issueDate: '2026-01-19' });
    await waitFor(() => expect(screen.queryByTestId('generate-documents-dialog')).toBeNull());
  });

  it('refuses a first number that is not a number', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const number = await screen.findByTestId('generate-first-number');
    await user.clear(number);
    await user.type(number, 'trei');
    await user.click(screen.getByTestId('generate-submit'));

    expect((await screen.findByTestId('generate-first-number-error')).textContent).toContain(
      'între 1 și 9995'
    );
    expect(requests('/documents/generate', 'POST')).toHaveLength(0);
  });

  it('marks a document behind its template with the correction it misses, not a newer layout version', async () => {
    const newestVersion = {
      version: 5,
      kind: 'layout',
      note: 'Tabelul nu mai lasă un rând singur pe pagină.',
    };
    const pendingVersions = [
      { ...newestVersion, legalChanges: [] },
      {
        version: 4,
        kind: 'correction',
        note: 'Diacriticele din antet sunt corectate.',
        legalChanges: [],
      },
    ];
    mockApi({
      items: [firstAid, report],
      behind: [
        {
          typeKey: 'decision_first_aid',
          title: firstAid.title,
          newestVersion,
          pendingVersions,
          runningJobId: null,
          clients: [
            {
              documentId: firstAidId,
              clientId,
              clientName: sampleClient.legalName,
              version: 3,
              editedDraft: false,
              behindTemplate: true,
              instructionChanges: [],
            },
          ],
        },
        {
          typeKey: 'control_report',
          title: report.title,
          newestVersion,
          pendingVersions,
          runningJobId: null,
          clients: [
            {
              documentId: '0d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6',
              clientId: '6f1e2d3c-4b5a-4968-8776-655443322110',
              clientName: 'ALT CLIENT SRL',
              version: 3,
              editedDraft: false,
              behindTemplate: true,
              instructionChanges: [],
            },
          ],
        },
      ],
    });
    mount();
    const user = userEvent.setup();

    await openSection(user, '1');
    const [decision] = await screen.findAllByTestId('document-row');
    const badge = await within(decision!).findByTestId('document-behind');
    expect(badge.textContent).toBe('Șablon actualizat');
    expect(badge.getAttribute('title')).toBe(
      'Versiunea 4 a șablonului: Diacriticele din antet sunt corectate. Generează documentul din nou ca să o preia.'
    );

    await openSection(user, '8');
    await waitFor(() => expect(screen.getAllByTestId('document-row')).toHaveLength(1));
    expect(within(screen.getByTestId('document-row')).queryByTestId('document-behind')).toBeNull();
    expect(requests('/documents/behind', 'GET')).toHaveLength(1);
  });

  it('lists documents in the folders of the binder, each with its number', async () => {
    mockApi({
      items: [
        {
          ...firstAid,
          issued: revision({ status: 'issued', issuedAt: '2026-09-19T11:00:00+00:00' }),
          draft: revision({ revision: 2, dataChanged: true }),
        },
        report,
      ],
    });
    const runtime = mount();
    const user = userEvent.setup();

    expect(await summaryOf('1')).toBe('0 din 6 emise · 1 de actualizat · 5 negenerate');
    expect(await summaryOf('2')).toBe('Negenerate');
    expect(await summaryOf('8')).toBe('Ciornă');
    expect(await summaryOf('9')).toBe('Negenerate');
    expect(screen.getByTestId('pack-legend').textContent).toBe(
      '0 emise1 de actualizat1 ciornă25 de negenerate'
    );
    expect(screen.getByTestId('pack-total').textContent).toBe('27 de documente în 15 secțiuni');
    expect(screen.queryByTestId('document-row')).toBeNull();
    expect(runtime.router.history.location.search).toBe('');

    await openSection(user, '1');
    const [decision] = await screen.findAllByTestId('document-row');
    expect(screen.getAllByTestId('document-missing')).toHaveLength(5);
    expect(screen.getAllByTestId('document-number').map((number) => number.textContent)).toEqual([
      '1.0',
      '1.1',
      '1.2',
      '1.3',
      '1.4',
      '1.5',
    ]);
    expect(within(decision!).getByTestId('document-number').textContent).toBe('1.3');
    expect(within(decision!).getByTestId('document-title').textContent).toBe(firstAid.title);
    expect(decision!.textContent).toContain('Decizia nr. 5 SSM');
    expect(within(decision!).getByTestId('document-issued').textContent).toBe('Emis · rev. 1');
    expect(within(decision!).getByTestId('document-draft').textContent).toBe('Ciornă · rev. 2');
    expect(within(decision!).getByTestId('document-data-changed')).toBeTruthy();
    expect(decision!.textContent).toContain('19.01.2026');
    expect(runtime.router.history.location.search).toBe('?section=decisions');

    await openSection(user, '8');
    await waitFor(() => expect(screen.getAllByTestId('document-row')).toHaveLength(1));
    const [form] = screen.getAllByTestId('document-row');
    expect(form!.textContent).toContain('Referat de control');
    expect(within(form!).queryByTestId('document-data-changed')).toBeNull();
    expect(within(form!).getByTestId('document-number').textContent).toBe('8');
    expect(runtime.router.history.location.search).toBe('?section=control-report');
  });

  it('flags a document behind its instructions, saying which module moved and what to regenerate first', async () => {
    const instructionsId = '0a1b2c3d-4e5f-4a6b-8c7d-0e9f8a7b6c5e';
    const themesId = '0a1b2c3d-4e5f-4a6b-8c7d-0e9f8a7b6c5f';
    const behindClient = (documentId: string, changes: unknown[]) => ({
      documentId,
      clientId,
      clientName: sampleClient.legalName,
      version: 2,
      editedDraft: false,
      behindTemplate: false,
      instructionChanges: changes,
    });
    const newVersion = {
      code: 'module_version',
      title: 'Lucrul la înălțime',
      newestVersionAt: '2026-10-12T09:30:00+00:00',
    };
    mockApi({
      items: [
        {
          ...report,
          id: instructionsId,
          typeKey: 'own_instructions',
          title: 'Instrucțiuni proprii de securitate și sănătate în muncă',
          draft: null,
          issued: revision({ id: '1b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5e', status: 'issued' }),
        },
        {
          ...report,
          id: themesId,
          typeKey: 'training_themes',
          title: 'Tematica și programul de instruire',
          draft: null,
          issued: revision({ id: '1b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5f', status: 'issued' }),
        },
      ],
      behind: [
        {
          typeKey: 'own_instructions',
          title: 'Instrucțiuni proprii de securitate și sănătate în muncă',
          newestVersion: { version: 2, kind: 'layout', note: null },
          pendingVersions: [],
          runningJobId: null,
          clients: [behindClient(instructionsId, [newVersion])],
        },
        {
          typeKey: 'training_themes',
          title: 'Tematica și programul de instruire',
          newestVersion: { version: 2, kind: 'layout', note: null },
          pendingVersions: [],
          runningJobId: null,
          clients: [
            behindClient(themesId, [
              newVersion,
              { code: 'module_added', title: 'Scări metalice', newestVersionAt: null },
            ]),
          ],
        },
      ],
    });
    mount();
    const user = userEvent.setup();

    await openSection(user, '3');
    const [instructions] = await screen.findAllByTestId('document-row');
    expect(within(instructions!).getByTestId('document-instructions-behind').textContent).toBe(
      'Instrucțiuni actualizate'
    );
    expect(within(instructions!).queryByTestId('document-behind')).toBeNull();
    expect(
      within(instructions!).getByTestId('document-instructions-behind-reason').textContent
    ).toBe(
      'Instrucțiunea „Lucrul la înălțime” are o versiune nouă din 12.10.2026. Generează documentul din nou.'
    );

    await openSection(user, '4');
    await waitFor(() => expect(screen.getAllByTestId('document-row')).toHaveLength(1));
    const themes = screen.getByTestId('document-row');
    expect(within(themes).getByTestId('document-issued').textContent).toBe('Emis · rev. 1');
    expect(within(themes).getByTestId('document-instructions-behind')).toBeTruthy();
    expect(within(themes).getByTestId('document-instructions-behind-reason').textContent).toBe(
      'Instrucțiunea „Lucrul la înălțime” are o versiune nouă din 12.10.2026. Instrucțiunea „Scări metalice” este aplicată de un post, dar documentul nu o cuprinde. Generează din nou mai întâi instrucțiunile proprii, apoi acest document.'
    );
    await user.click(within(themes).getByTestId('document-actions'));
    expect(await screen.findByTestId('document-regenerate')).toBeTruthy();
  });

  it('lists the instruction modules the own instructions annex, at the version they cite', async () => {
    const moduleId = 'c1c1c1c1-0000-4000-8000-000000000001';
    const annexed = 'c1c1c1c1-0000-4000-8000-000000000011';
    mockApi({
      items: [
        {
          ...report,
          typeKey: 'own_instructions',
          title: 'Instrucțiuni proprii de securitate și sănătate în muncă',
          draft: revision({
            annexes: [
              {
                number: 1,
                title: 'Scări metalice',
                moduleId,
                version: { id: annexed, number: 1, createdAt: '2026-09-26T10:00:00+00:00' },
                newerVersion: { number: 2, createdAt: '2026-10-02T10:00:00+00:00' },
              },
            ],
          }),
        },
      ],
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
    );
    const annexName = 'Instrucțiuni proprii - rev. 1 - Anexa 1 - I.P.S.S.M. Scări metalice.docx';
    const fallback = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      new URL(String(input)).pathname.endsWith('/annexes/1')
        ? new Response('PK', {
            headers: {
              'Content-Type': docxType,
              'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(annexName)}`,
            },
          })
        : fallback(input, init)
    );
    mount();
    const user = userEvent.setup();

    await openSection(user, '3');
    const [annex] = await screen.findAllByTestId('document-annex');
    expect(within(annex!).getByTestId('document-annex-title').textContent).toBe(
      'Anexa 1: I.P.S.S.M. Scări metalice'
    );
    expect(within(annex!).getByTestId('document-annex-title').getAttribute('href')).toBe(
      `/instructiuni/${moduleId}?version=${annexed}`
    );
    expect(annex!.textContent).toContain('Versiunea 1');
    expect(annex!.textContent).toContain('26.09.2026');
    expect(within(annex!).getByTestId('document-annex-newer').textContent).toBe(
      'Versiune nouă în bibliotecă · 02.10.2026'
    );

    await user.click(within(annex!).getByTestId('document-annex-actions'));
    await user.click(await screen.findByTestId('document-annex-download'));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe(annexName);
    expect(
      fetchMock.mock.calls.some(
        ([input]) =>
          new URL(String(input)).pathname ===
          `/documents/${report.id}/revisions/${revision().id}/annexes/1`
      )
    ).toBe(true);
  });

  it('downloads the Word file of the own instructions with its annexes from the API', async () => {
    const annex = {
      number: 1,
      title: 'Scări metalice',
      moduleId: 'c1c1c1c1-0000-4000-8000-000000000001',
      version: {
        id: 'c1c1c1c1-0000-4000-8000-000000000011',
        number: 1,
        createdAt: '2026-09-26T10:00:00+00:00',
      },
      newerVersion: null,
    };
    mockApi({
      items: [
        {
          ...report,
          typeKey: 'own_instructions',
          title: 'Instrucțiuni proprii de securitate și sănătate în muncă',
          draft: revision({ annexes: [annex] }),
        },
      ],
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
    );
    const fallback = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      new URL(String(input)).pathname.endsWith('/word')
        ? new Response('PK', {
            headers: {
              'Content-Type': docxType,
              'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent('Instrucțiuni - rev. 1.docx')}`,
            },
          })
        : fallback(input, init)
    );
    mount();
    const user = userEvent.setup();

    await openSection(user, '3');
    const [row] = await screen.findAllByTestId('document-row');
    await user.click(within(row!).getByTestId('document-actions'));
    await user.click(await screen.findByTestId('document-download-draft'));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe(
      'Instrucțiuni - rev. 1.docx'
    );
    expect(
      fetchMock.mock.calls.some(([input]) =>
        new URL(String(input)).pathname.endsWith(`/revisions/${revision().id}/download`)
      )
    ).toBe(false);
  });

  it('links every document to the editor and marks a draft edited by hand', async () => {
    mockApi({
      items: [{ ...firstAid, draft: revision({ editedAt: '2026-09-19T12:00:00+00:00' }) }, report],
    });
    mount();
    const user = userEvent.setup();

    const decision = await openMenu(user, 'primul ajutor');
    expect(within(decision).getByTestId('document-title').getAttribute('href')).toBe(
      `/clienti/${clientId}/documente-ssm/${firstAidId}`
    );
    expect(within(decision).getByTestId('document-edited').textContent).toBe('Modificat');

    expect((await screen.findByTestId('document-open')).textContent).toBe('Deschide și modifică');
    await user.click(screen.getByTestId('document-regenerate'));
    expect((await screen.findByTestId('document-dialog')).textContent).toContain(
      'modificările tale se pierd'
    );
  });

  it('offers a draft as a real link through the API under its name, signed when the menu opens', async () => {
    mockApi({ items: [firstAid] });
    mount();
    const user = userEvent.setup();
    expect(requests(`/revisions/${firstAid.draft!.id}/download`, 'GET')).toHaveLength(0);

    await openMenu(user, 'primul ajutor');
    const anchor = await screen.findByTestId('document-download-draft');
    await waitFor(() => expect(anchor.getAttribute('href')).toContain('/files/download?'));

    const address = new URL(anchor.getAttribute('href')!);
    expect(address.origin + address.pathname).toBe('http://localhost:8787/files/download');
    expect(address.searchParams.get('source')).toBe('https://files.example.test/signed');
    expect(address.searchParams.get('name')).toBe(
      'Decizia privind responsabilii cu primul ajutor - rev. 1.docx'
    );
    expect(address.searchParams.get('disposition')).toBe('attachment');
    expect(anchor.getAttribute('target')).toBeNull();
    expect(requests(`/revisions/${firstAid.draft!.id}/download`, 'GET')).toHaveLength(1);
    expect(requests('/signed', 'GET')).toHaveLength(0);
  });

  it('downloads the whole set as one archive, of Word files or of the PDFs made at issuing', async () => {
    const issued = revision({ status: 'issued', issuedAt: '2026-09-19T11:00:00+00:00' });
    mockApi({ items: [firstAid, { ...report, draft: null, issued: { ...issued, hasPdf: true } }] });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
    );
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-archive'));
    expect((await screen.findByTestId('documents-archive-pdf')).textContent).toContain('1 din 2');
    await user.click(screen.getByTestId('documents-archive-docx'));

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe(
      'VELOCE CAFE SRL - documentația SSM - Word.zip'
    );
    const [[url]] = requests('/documents/archive', 'GET') as [[string]];
    expect(Object.fromEntries(new URL(String(url)).searchParams)).toEqual({
      set: 'occupational_safety',
      format: 'docx',
    });

    await user.click(await screen.findByTestId('documents-archive'));
    await user.click(await screen.findByTestId('documents-archive-pdf'));
    await waitFor(() => expect(requests('/documents/archive', 'GET')).toHaveLength(2));
    const [, [pdfUrl]] = requests('/documents/archive', 'GET') as [unknown, [string]];
    expect(new URL(String(pdfUrl)).searchParams.get('format')).toBe('pdf');
  });

  it('offers no PDF archive before anything is issued, and says when there is nothing to archive', async () => {
    mockApi({
      items: [firstAid],
      archive: () =>
        Response.json(
          { error: 'conflict', message: 'Nothing.', reason: 'nothing_to_archive' },
          { status: 409 }
        ),
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-archive'));
    expect((await screen.findByTestId('documents-archive-pdf')).getAttribute('aria-disabled')).toBe(
      'true'
    );
    await user.click(screen.getByTestId('documents-archive-docx'));
    expect((await screen.findByTestId('documents-error')).textContent).toBe(
      'Niciun document nu este generat încă.'
    );
  });

  it('offers the PDF of an issued revision that has one, and asks the API for that format', async () => {
    const issued = revision({ status: 'issued', issuedAt: '2026-09-19T11:00:00+00:00' });
    mockApi({
      items: [
        { ...firstAid, draft: null, issued: { ...issued, hasPdf: true } },
        { ...report, draft: null, issued },
      ],
    });
    mount();
    const user = userEvent.setup();

    await openMenu(user, 'primul ajutor');
    const pdf = await screen.findByTestId('document-open-pdf');
    await waitFor(() => expect(pdf.getAttribute('href')).toContain('/files/download?'));
    expect(new URL(pdf.getAttribute('href')!).searchParams.get('disposition')).toBe('inline');
    expect(pdf.getAttribute('target')).toBe('_blank');
    const formats = (requests('/download', 'GET') as [string][]).map((call) =>
      new URL(String(call[0])).searchParams.get('format')
    );
    expect(formats).toContain('pdf');
    await user.keyboard('{Escape}');

    // Issued before PDFs were made, or where no converter runs.
    await openMenu(user, report.title, '8');
    expect(await screen.findByTestId('document-download-issued')).toBeTruthy();
    expect(screen.queryByTestId('document-open-pdf')).toBeNull();
  });

  it('prints a draft through a PDF made of its file, and an issued revision from its own PDF', async () => {
    const issued = revision({
      id: '2c3e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d',
      status: 'issued',
      issuedAt: '2026-09-19T11:00:00+00:00',
    });
    mockApi({
      items: [{ ...firstAid, issued: { ...issued, hasPdf: true } }],
      action: () => new Response('%PDF-1.7', { headers: { 'Content-Type': 'application/pdf' } }),
    });
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:printed', revokeObjectURL: () => {} })
    );
    mount();
    const user = userEvent.setup();

    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-print-draft'));
    await waitFor(() => expect(requests('/print', 'POST')).toHaveLength(1));
    expect(requests(`/revisions/${firstAid.draft!.id}/download`, 'GET')).not.toHaveLength(0);
    expect(await screen.findByTestId('print-frame')).toBeTruthy();

    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-print-issued'));
    await waitFor(() =>
      expect(requests(`/revisions/${issued.id}/download`, 'GET').length).toBeGreaterThan(0)
    );
    const formats = (requests(`/revisions/${issued.id}/download`, 'GET') as [string][]).map(
      (call) => new URL(String(call[0])).searchParams.get('format')
    );
    expect(formats).toContain('pdf');
    expect(requests('/print', 'POST')).toHaveLength(1);
  });

  it('downloads the PDF to print where the browser cannot show one', async () => {
    Object.defineProperty(navigator, 'pdfViewerEnabled', { value: false, configurable: true });
    mockApi({
      items: [firstAid],
      action: () => new Response('%PDF-1.7', { headers: { 'Content-Type': 'application/pdf' } }),
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
    );
    mount();
    const user = userEvent.setup();

    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-print-draft'));

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe(
      '1.3 Decizia privind responsabilii cu primul ajutor.pdf'
    );
    expect(await screen.findByText(/Deschide fișierul și tipărește-l/)).toBeTruthy();
  });

  it('says so when a document cannot be prepared for printing', async () => {
    mockApi({
      items: [firstAid],
      action: () =>
        Response.json(
          { error: 'service_unavailable', message: 'No PDF.', reason: 'pdf_unavailable' },
          { status: 503 }
        ),
    });
    mount();
    const user = userEvent.setup();

    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-print-draft'));

    expect((await screen.findByTestId('documents-error')).textContent).toContain(
      'serviciul care face PDF-ul nu răspunde acum'
    );
  });

  it('says that nothing was issued when the PDF could not be made', async () => {
    mockApi({
      items: [firstAid],
      action: () =>
        Response.json(
          { code: 'service_unavailable', message: 'No PDF.', reason: 'pdf_unavailable' },
          { status: 503 }
        ),
    });
    mount();
    const user = userEvent.setup();

    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-issue'));
    expect((await screen.findByTestId('document-dialog')).textContent).toContain('PDF');
    await user.click(screen.getByTestId('document-confirm'));
    expect((await screen.findByTestId('documents-error')).textContent).toContain(
      'documentul nu a fost emis'
    );
  });

  it('issues a draft after a confirmation that says it becomes final', async () => {
    mockApi({ items: [firstAid] });
    mount();
    const user = userEvent.setup();

    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-issue'));
    const dialog = await screen.findByTestId('document-dialog');
    expect(dialog.textContent).toContain('Un document emis nu se mai modifică');
    await user.click(screen.getByTestId('document-confirm'));

    expect(await screen.findByText(/a fost emis\./)).toBeTruthy();
    expect(requests(`/documents/${firstAidId}/issue`, 'POST')).toHaveLength(1);
  });

  it('asks again before issuing a file that still has text to fill in', async () => {
    mockApi({
      items: [firstAid],
      action: (init) =>
        JSON.parse(String(init?.body ?? '{}')).acceptUnfilled === true
          ? Response.json({ document: firstAid })
          : Response.json(
              { code: 'conflict', message: 'Unfilled.', reason: 'unfilled_text' },
              { status: 409 }
            ),
    });
    mount();
    const user = userEvent.setup();

    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-issue'));
    await user.click(await screen.findByTestId('document-confirm'));

    const confirm = await screen.findByRole('button', { name: 'Emite oricum' });
    expect(screen.getByTestId('document-dialog').textContent).toContain('„DE COMPLETAT”');
    expect(screen.queryByTestId('documents-error')).toBeNull();
    await user.click(confirm);

    expect(await screen.findByText(/a fost emis\./)).toBeTruthy();
    expect(requests(`/documents/${firstAidId}/issue`, 'POST')).toHaveLength(2);
  });

  it('counts the documents not generated yet, and offers no Word upload in a row menu', async () => {
    mockApi({ items: [firstAid] });
    mount();
    const user = userEvent.setup();

    expect(await Promise.all(['4', '9', '10'].map(summaryOf))).toEqual([
      'Negenerate',
      'Negenerate',
      'Negenerat',
    ]);

    await openMenu(user, 'primul ajutor', '1');
    expect(screen.getByTestId('document-regenerate')).toBeTruthy();
    expect(screen.queryByTestId('document-upload')).toBeNull();
    expect(screen.queryByTestId('document-file-input')).toBeNull();
  });

  it('shows an edited plan draft as modified and regeneratable like any other document', async () => {
    const plan = {
      ...firstAid,
      id: 'a3f1c2d4-5b6e-4f70-8a91-b2c3d4e5f607',
      typeKey: 'prevention_plan',
      title: 'Planul de prevenire și protecție',
      decisionNumber: null,
      draft: revision({ editedAt: '2026-09-19T12:00:00+00:00' }),
    };
    mockApi({ items: [firstAid, plan] });
    mount();
    const user = userEvent.setup();

    const row = await openMenu(user, 'Planul de prevenire', '10');
    expect(within(row).getByTestId('document-edited').textContent).toBe('Modificat');
    expect(screen.getByTestId('document-regenerate')).toBeTruthy();
    expect(screen.queryByTestId('document-upload')).toBeNull();
  });

  it('warns that regenerating a draft loses hand edits, and deletes a draft', async () => {
    mockApi({ items: [firstAid] });
    mount();
    const user = userEvent.setup();

    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-regenerate'));
    expect((await screen.findByTestId('document-dialog')).textContent).toContain(
      'Modificările făcute de mână în fișier se pierd'
    );
    await user.click(screen.getByTestId('document-confirm'));
    expect(await screen.findByText(/a fost generat din nou\./)).toBeTruthy();
    expect(requests(`/documents/${firstAidId}/regenerate`, 'POST')).toHaveLength(1);

    await waitFor(() => expect(screen.queryByTestId('document-dialog')).toBeNull());
    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-delete-draft'));
    await user.click(await screen.findByTestId('document-confirm'));
    expect(await screen.findByText(/Ciorna pentru .* a fost ștearsă\./)).toBeTruthy();
    expect(requests(`/documents/${firstAidId}/draft`, 'DELETE')).toHaveLength(1);
  });

  it('starts a draft from an issued document and opens it, and says what regenerating leaves out', async () => {
    const issued = revision({ status: 'issued', issuedAt: '2026-09-19T11:00:00+00:00' });
    mockApi({ items: [{ ...firstAid, draft: null, issued }, report] });
    mount();
    const user = userEvent.setup();

    await openMenu(user, 'Referat de control', '8');
    expect(screen.queryByTestId('document-edited')).toBeNull();
    expect(screen.queryByTestId('document-start-draft')).toBeNull();
    await user.keyboard('{Escape}');

    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-regenerate'));
    expect((await screen.findByTestId('document-dialog')).textContent).toContain(
      'Ca să le păstrezi, alege „Modifică documentul emis”'
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('document-dialog')).toBeNull());

    await openMenu(user, 'primul ajutor');
    await user.click(await screen.findByTestId('document-start-draft'));
    await waitFor(() => expect(requests(`/documents/${firstAidId}/draft`, 'POST')).toHaveLength(1));
    expect(await screen.findByTestId('editor-back')).toBeTruthy();
  });

  it('offers no editing for document 13, and says why under its title', async () => {
    const issued = revision({
      id: '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f',
      status: 'issued',
      issuedAt: '2026-09-19T11:00:00+00:00',
      hasPdf: true,
    });
    const duties = {
      ...report,
      id: '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a',
      typeKey: 'ssm_duties',
      title: 'Atribuții și răspunderi SSM',
      editable: false,
    };
    mockApi({
      items: [
        { ...duties, draft: revision({ revision: 2 }), issued },
        { ...firstAid, draft: null, issued },
      ],
    });
    mount();
    const user = userEvent.setup();

    const row = await openMenu(user, 'Atribuții și răspunderi SSM', '13');
    expect(within(row).getByTestId('document-built-from-data').textContent).toBe(
      'Se generează din datele clientului; o regulă a unui post se adaugă prin instrucțiunile proprii.'
    );
    expect((await screen.findByTestId('document-open')).textContent).toBe('Deschide');
    expect(screen.getByTestId('document-issue')).toBeTruthy();
    expect(screen.getByTestId('document-download-draft')).toBeTruthy();
    expect(screen.getByTestId('document-print-draft')).toBeTruthy();
    expect(screen.getByTestId('document-open-pdf')).toBeTruthy();
    expect(screen.getByTestId('document-regenerate')).toBeTruthy();
    expect(screen.getByTestId('document-delete-draft')).toBeTruthy();
    expect(screen.queryByTestId('document-start-draft')).toBeNull();
  });

  it('says where a sheet of document 14 is changed, since the document is not edited', async () => {
    mockApi({
      items: [{ ...report, typeKey: 'risk_factor_sheets', title: 'Fișele', editable: false }],
    });
    mount();
    const row = await openMenu(userEvent.setup(), 'Fișele', '14');
    expect(within(row).getByTestId('document-built-from-data').textContent).toBe(
      'Se generează din datele clientului; o fișă se schimbă din pagina postului și din datele locului de muncă.'
    );
  });

  it('offers no draft from an issued document 13, only regenerating it', async () => {
    mockApi({
      items: [
        {
          ...report,
          id: '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a',
          typeKey: 'ssm_duties',
          title: 'Atribuții și răspunderi SSM',
          editable: false,
          draft: null,
          issued: revision({ status: 'issued', issuedAt: '2026-09-19T11:00:00+00:00' }),
        },
      ],
    });
    mount();
    const user = userEvent.setup();
    await openMenu(user, 'Atribuții și răspunderi SSM', '13');
    expect((await screen.findByTestId('document-open')).textContent).toBe('Deschide');
    expect(screen.queryByTestId('document-start-draft')).toBeNull();
    await user.click(screen.getByTestId('document-regenerate'));
    const dialog = await screen.findByTestId('document-dialog');
    expect(dialog.textContent).toContain(
      'Se creează o ciornă nouă, completată cu datele de acum ale clientului.'
    );
    expect(dialog.textContent).not.toContain('Modifică documentul emis');
  });

  it('groups the menu by the revision each action works on', async () => {
    const issued = revision({
      id: '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f',
      revision: 1,
      status: 'issued',
      issuedAt: '2026-09-19T11:00:00+00:00',
      hasPdf: true,
    });
    mockApi({
      items: [
        { ...firstAid, draft: revision({ revision: 2 }), issued },
        { ...report, draft: null, issued },
      ],
    });
    mount();
    const user = userEvent.setup();

    await openMenu(user, 'primul ajutor');
    const draftGroup = await screen.findByRole('group', { name: 'Ciorna · rev. 2' });
    const issuedGroup = screen.getByRole('group', { name: 'Documentul emis · rev. 1' });
    expect(within(draftGroup).getByTestId('document-issue').textContent).toBe('Emite');
    expect(within(draftGroup).getByTestId('document-download-draft').textContent).toBe(
      'Descarcă Word'
    );
    expect(within(issuedGroup).getByTestId('document-download-issued').textContent).toBe(
      'Descarcă Word'
    );
    expect(within(issuedGroup).getByTestId('document-open-pdf').textContent).toBe('Deschide PDF');
    expect(screen.queryByTestId('document-start-draft')).toBeNull();
    await user.keyboard('{Escape}');

    await openMenu(user, 'Referat de control', '8');
    expect((await screen.findByTestId('document-open')).textContent).toBe('Deschide');
    expect(screen.queryByRole('group', { name: /^Ciorna/ })).toBeNull();
    expect(screen.getByRole('group', { name: 'Documentul emis · rev. 1' })).toBeTruthy();
    expect(screen.getByTestId('document-start-draft').textContent).toBe('Modifică documentul emis');
  });

  it('goes back to the list it was opened from, instead of adding the list again', async () => {
    mockApi({ items: [firstAid, report] });
    const runtime = mount();
    const user = userEvent.setup();
    await openSection(user, '1');
    const [title] = await screen.findAllByTestId('document-title');
    await user.click(title!);
    await waitFor(() =>
      expect(screen.getByTestId('editor-frame').getAttribute('data-ready')).toBe('true')
    );
    await user.click(screen.getByTestId('editor-back'));
    await screen.findAllByTestId('document-row');
    expect(runtime.router.history.location.pathname).toBe(`/clienti/${clientId}/documente-ssm`);
    expect(runtime.router.history.location.search).toBe('?section=decisions');
    expect(runtime.router.history.length).toBe(3);
  });

  it("follows the link to the list from an editor opened directly, to the document's section", async () => {
    mockApi({ items: [firstAid, report] });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm/${firstAidId}`
    );
    const user = userEvent.setup();
    // The placeholder's back link is replaced once the editor loads.
    await waitFor(() =>
      expect(screen.getByTestId('editor-frame').getAttribute('data-ready')).toBe('true')
    );
    await user.click(screen.getByTestId('editor-back'));
    await screen.findAllByTestId('document-row');
    expect(runtime.router.history.location.pathname).toBe(`/clienti/${clientId}/documente-ssm`);
    expect(runtime.router.history.location.search).toBe('?section=decisions');
    expect(runtime.router.history.length).toBe(2);
  });

  const refused = (missing?: string[]) => () =>
    Response.json(
      { error: 'conflict', message: 'missing', reason: 'missing_document_data', missing },
      { status: 409 }
    );

  const regenerateRow = async (user: ReturnType<typeof userEvent.setup>, title: string) => {
    await openMenu(user, title);
    await user.click(await screen.findByTestId('document-regenerate'));
    await user.click(await screen.findByTestId('document-confirm'));
  };

  it('lists what a refused document lacks as the rows of the form, and the toast of the save leads back to it', async () => {
    mockApi({
      role: 'specialist',
      items: [firstAid],
      readiness: { ready: false, missing: ['client.representativeRole', 'responsible.first_aid'] },
      action: refused(['client.representativeRole']),
    });
    const runtime = mount();
    const user = userEvent.setup();

    await regenerateRow(user, 'primul ajutor');
    expect((await screen.findByTestId('documents-error')).textContent).toBe(
      'Nu am putut genera din nou „1.3 Decizia privind responsabilii cu primul ajutor”. Completează mai întâi:'
    );
    const rows = await screen.findAllByTestId('documents-missing-row');
    expect(rows.map((row) => row.textContent)).toEqual(['Funcția reprezentantului legal']);
    expect(screen.getByTestId('documents-missing-place').textContent).toContain(
      'Firmă și puncte de lucru'
    );

    await user.click(rows[0]!);
    const role = await screen.findByTestId('details-representative-role');
    await waitFor(() => expect(document.activeElement).toBe(role));
    expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}/detalii`);
    await user.type(role, 'Administrator');
    await user.click(screen.getByTestId('legal-representative-save'));
    await user.click(await screen.findByRole('button', { name: 'Înapoi la document' }));

    await waitFor(() =>
      expect(
        document.getElementById('document-decision_first_aid')?.hasAttribute('data-pointed')
      ).toBe(true)
    );
    expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}/documente-ssm`);
    expect(sessionStorage.getItem('ssm-usor:way-back')).toBeNull();
  });

  it('gives a refused document one row per position behind its codes, and none for the rest', async () => {
    mockApi({
      items: [firstAid],
      readiness: {
        ready: false,
        missing: ['positions.equipment', 'positions.instructions'],
        undecidedJobPositions: [
          { id: 'p-contabil', name: 'Contabil', undecided: ['equipment', 'instructions'] },
        ],
      },
      action: refused(['positions.equipment']),
    });
    mount();
    const user = userEvent.setup();

    await regenerateRow(user, 'primul ajutor');
    const rows = await screen.findAllByTestId('documents-missing-row');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Contabil · echipament de protecțieArticolele postului, sau că nu are nevoie de echipament.',
    ]);
    expect(rows[0]!.getAttribute('href')).toBe(
      `/clienti/${clientId}/posturi/p-contabil#protective-equipment`
    );
  });

  it('says what a decision 1.5 kept under 10 employees needs when regenerating it is refused', async () => {
    mockApi({
      items: [
        {
          ...firstAid,
          typeKey: 'decision_workers_representative',
          title: 'Decizia privind reprezentanții lucrătorilor',
        },
      ],
      action: refused(['responsible.workers_representative']),
    });
    mount();
    const user = userEvent.setup();

    await regenerateRow(user, 'reprezentanții lucrătorilor');
    const row = await screen.findByTestId('documents-missing-row');
    expect(row.textContent).toBe(
      'Reprezentantul lucrătorilorAles dintre lucrătorii actuali. Decizia îl numește și când clientul are sub 10 lucrători.'
    );
    expect(row.getAttribute('href')).toBe(
      `/clienti/${clientId}/instruire?focus=workers-representative`
    );
  });

  it('says data is missing when a refusal does not name it', async () => {
    mockApi({ items: [firstAid], action: refused() });
    mount();
    const user = userEvent.setup();

    await regenerateRow(user, 'primul ajutor');
    expect((await screen.findByTestId('documents-error')).textContent).toBe(
      'Lipsesc date de care documentul are nevoie. Completează-le în paginile clientului, apoi generează documentul din nou.'
    );
    expect(screen.queryByTestId('documents-missing-row')).toBeNull();
  });

  it('only offers downloads and printing for an archived client', async () => {
    mockApi({
      client: { ...sampleClient, archivedAt: '2026-09-18T10:00:00+00:00' },
      items: [firstAid],
    });
    mount();
    const user = userEvent.setup();

    await openMenu(user, 'primul ajutor');
    expect(await screen.findByTestId('document-download-draft')).toBeTruthy();
    expect(screen.getByTestId('document-print-draft')).toBeTruthy();
    expect(screen.queryByTestId('document-regenerate')).toBeNull();
    expect(screen.queryByTestId('document-issue')).toBeNull();
    expect(screen.queryByTestId('documents-generate')).toBeNull();
  });

  it('offers specialist copy for admin-only organization fields and inline "Nu există zone" inside the generate dialog', async () => {
    mockApi({
      role: 'specialist',
      readiness: {
        ready: false,
        missing: ['provider.legalName'],
        waitingDocuments: [{ typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] }],
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const dialog = await screen.findByTestId('generate-documents-dialog');
    const orgGroup = within(dialog)
      .getAllByTestId('generate-missing-place')
      .find((group) => group.getAttribute('data-place') === 'organization')!;

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    await user.click(within(orgGroup).getByTestId('generate-missing-copy'));
    expect(writeText).toHaveBeenCalledWith(
      'Pentru generarea documentației SSM lipsesc următoarele date ale organizației:\n- Denumirea legală'
    );

    const waitingSection = within(dialog).getByTestId('generate-waiting');
    await user.click(await within(waitingSection).findByTestId('risk-zones-none-inline'));
    await waitFor(() => expect(within(dialog).queryByTestId('generate-waiting')).toBeNull());
    expect(requests('/risk-zones-state', 'PUT')).toHaveLength(1);
  });

  it('hides inline "Nu există zone" when the client has pending risk zone suggestions', async () => {
    mockApi({
      readiness: {
        ready: true,
        missing: [],
        waitingDocuments: [{ typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] }],
      },
      riskZones: {
        state: 'undecided',
        zones: [],
        factors: [],
        suggestions: [{ name: 'Tablou electric', existingZoneId: null, factors: [] }],
        ignoredSuggestions: [],
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    const waitingSection = await screen.findByTestId('generate-waiting');
    await waitFor(() => expect(requests('/risk-zones', 'GET').length).toBeGreaterThan(0));
    expect(within(waitingSection).queryByTestId('risk-zones-none-inline')).toBeNull();
    expect(within(waitingSection).getByTestId('generate-waiting-row').getAttribute('href')).toBe(
      `/clienti/${clientId}/posturi#risk-zones`
    );
  });

  it('renders a selectable text fallback when clipboard copy fails', async () => {
    mockApi({
      role: 'specialist',
      readiness: { ready: false, missing: ['provider.legalName'] },
    });
    mount();
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'));

    await user.click(await screen.findByTestId('documents-generate'));
    await user.click(await screen.findByTestId('generate-missing-copy'));
    const fallback = await screen.findByTestId('generate-missing-copy-fallback');
    expect((within(fallback).getByRole('textbox') as HTMLTextAreaElement).value).toContain(
      '- Denumirea legală'
    );
  });
});
