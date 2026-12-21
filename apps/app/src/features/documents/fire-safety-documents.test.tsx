import { fireSafetyDocumentTypeKeys } from '@ssm-usor/contracts';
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

import { fireSafetyHeadcountRule } from './document-labels';

vi.mock('./document-editor', () => import('@/test/fake-document-editor'));

const sampleClient = clientRecord({
  tradeRegisterNumber: 'J40/1234/2019',
  addressLine: 'Calea Victoriei 122A',
});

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

const fireDocument = (
  id: string,
  typeKey: string,
  title: string,
  period: number | null = null
) => ({
  id,
  clientId,
  typeKey,
  title,
  decisionNumber: null,
  editable: true,
  period,
  draft: revision({ id: id.replace(/^./, 'f') }),
  issued: null,
});

const reportTitle = 'Raportul de evaluare a capacității de apărare împotriva incendiilor';
const report2026 = fireDocument(
  'de8f9a0e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
  'fire_annual_report',
  reportTitle,
  20262
);
const report2025 = {
  ...fireDocument('ef9a0b1e-2a6b-4c3d-8e7f-1a2b3c4d5e6f', 'fire_annual_report', reportTitle, 20261),
  draft: null,
  issued: revision({ id: '0a1b2c3d-2a6b-4c3d-8e7f-1a2b3c4d5e6f', status: 'issued' }),
};

const registersId = '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f';
const permit = fireDocument(
  '6e1f2a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
  'fire_work_permit',
  'Permis de lucru cu foc'
);
const registers = fireDocument(registersId, 'fire_registers', 'Registre SU');
const cover = fireDocument(
  '7f2a3b9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
  'fire_cover_registers',
  'Copertă registre SU'
);
const ssmReport = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  clientId,
  typeKey: 'control_report',
  title: 'Referat de control',
  decisionNumber: null,
  editable: true,
  draft: revision({ id: '1b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d' }),
  issued: null,
};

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

type Route = (init: RequestInit | undefined) => Response;

function mockApi({
  client = sampleClient,
  role = 'owner' as MeResponseMembershipRole,
  planItems = [] as unknown[],
  sites = [] as unknown[],
  fireItems = [] as unknown[],
  lastGeneration = null as { issueDate: string; firstDecisionNumber: number } | null,
  ssmItems = [] as unknown[],
  readiness = { ready: true, missing: [] as string[] },
  notApplicable = [] as string[],
  currentEmployeeCount = 12,
  generate = (() =>
    Response.json({ created: [cover, registers], skipped: [] }, { status: 201 })) as Route,
  behind = [] as unknown[],
} = {}) {
  mockRoutes(
    (init, url) => {
      const { pathname } = url;
      const fireSafety = url.searchParams.get('set') === 'fire_safety';
      if (pathname === `/clients/${clientId}`) return Response.json({ client });
      if (pathname === `/clients/${clientId}/fire-equipment`) {
        return Response.json({ items: [] } satisfies FireEquipmentListResponse);
      }
      if (pathname === `/clients/${clientId}/fire-installations`) {
        return Response.json({ items: [] } satisfies FireInstallationListResponse);
      }
      if (
        `${pathname}${url.search}` === `/imports?clientId=${clientId}&kind=client&status=confirmed`
      ) {
        return Response.json({ items: [] } satisfies ImportListResponse);
      }
      if (pathname === '/documents/behind') return Response.json({ items: behind });
      if (pathname === `/clients/${clientId}/documents`) {
        return Response.json(
          fireSafety
            ? { items: fireItems, lastGeneration, notApplicable, currentEmployeeCount }
            : {
                items: ssmItems,
                lastGeneration: null,
                notApplicable: [],
                currentEmployeeCount: 6,
              }
        );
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
          ...readiness,
        });
      }
      if (
        pathname === `/clients/${clientId}/fire-safety` ||
        pathname === `/clients/${clientId}/fire-substances/state`
      )
        return Response.json({});
      if (pathname === `/clients/${clientId}/document-details`) {
        return Response.json({ documentDetails });
      }
      if (pathname === '/evacuation-plans') return Response.json({ items: planItems });
      if (pathname === `/clients/${clientId}/workplaces`) return Response.json({ items: sites });
      if (pathname === `/clients/${clientId}/documents/generate`) return generate(init);
      if (pathname.endsWith('/download')) {
        return Response.json({
          url: 'https://files.example.test/signed',
          fileName: 'Registre SU - rev. 1.docx',
          expiresInSeconds: 60,
        });
      }
      if (pathname === '/signed') return new Response(new Uint8Array([80, 75, 3, 4]));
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

const requests = (suffix: string, method = 'GET') =>
  fetchMock.mock.calls
    .filter(
      ([input, init]) =>
        new URL(String(input)).pathname.endsWith(suffix) && (init?.method ?? 'GET') === method
    )
    .map(([input, init]) => ({ url: new URL(String(input)), init }));

const firePath = `/clienti/${clientId}/documente-su`;

const mount = (path = firePath) => mountApp(authFixture(makeSession()).client, path);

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

const shownSection = () => screen.getByTestId('pack-section');

const shownRows = () => within(shownSection()).getAllByRole('row').slice(1);

const titleOf = (row: HTMLElement) =>
  row.querySelector('[data-testid="document-title"], [data-testid="document-missing-title"]')!
    .textContent;

const allBuilt = [
  ...(
    [
      ['fire_cover_decisions', 'Copertă – Deciziile interne în domeniul situațiilor de urgență'],
      ['fire_decision_organization', 'Decizia privind organizarea apărării împotriva incendiilor'],
      ['fire_decision_training', 'Decizia privind instruirea în domeniul situațiilor de urgență'],
      ['fire_decision_open_fire', 'Decizia privind lucrul cu foc deschis'],
      ['fire_decision_smoking', 'Decizia privind fumatul'],
      ['fire_decision_technician', 'Decizia privind cadrul tehnic PSI'],
      [
        'fire_decision_instructions',
        'Decizia privind instrucțiunile de apărare împotriva incendiilor',
      ],
      ['fire_decision_waste', 'Decizia privind colectarea deșeurilor'],
      ['fire_decision_seasons', 'Decizia privind perioadele caniculare și sezonul rece'],
      ['fire_decision_control', 'Decizia privind controlul propriu'],
      [
        'fire_cover_own_instructions',
        'Copertă – Instrucțiunile proprii în domeniul situațiilor de urgență',
      ],
      ['fire_own_instructions', 'Instrucțiuni proprii în domeniul situațiilor de urgență'],
      [
        'fire_cover_training_themes',
        'Copertă – Tematica de instruire în domeniul situațiilor de urgență',
      ],
      ['fire_training_themes', 'Tematica de instruire în domeniul situațiilor de urgență'],
      ['fire_training_schedule', 'Graficul anual de instruire în domeniul situațiilor de urgență'],
      ['fire_cover_tests', 'Copertă – Testele de verificare a cunoștințelor'],
      ['fire_test_hiring', 'Test la angajare'],
      ['fire_test_annual', 'Test anual'],
      ['fire_means_list', 'Lista mijloacelor de apărare împotriva incendiilor'],
      [
        'fire_workplace_organization',
        'Organizarea apărării împotriva incendiilor la locul de muncă',
      ],
      ['fire_substances_list', 'Lista substanțelor periculoase'],
      ['fire_maintenance_schedules', 'Graficele de întreținere și verificare'],
    ] as const
  ).map(([typeKey, title], index) =>
    fireDocument(`${index}0e1f2a3-2a6b-4c3d-8e7f-1a2b3c4d5e6f`, typeKey, title)
  ),
  cover,
  registers,
  permit,
  fireDocument(
    '9b4c5d9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
    'fire_installation_register',
    'Registru de control pentru instalațiile de apărare împotriva incendiilor'
  ),
  fireDocument(
    'ac5d6e9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
    'fire_extinguisher_register',
    'Registru de evidență a controlului stingătoarelor de incendiu'
  ),
  fireDocument(
    'af5d6e9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
    'fire_drills',
    'Graficul și raportul exercițiilor de intervenție și evacuare'
  ),
  fireDocument(
    'b05d6e9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
    'fire_control_report',
    'Raport de control propriu'
  ),
  fireDocument(
    'b15d6e9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
    'fire_outside_staff_training',
    'Proces-verbal de instructaj pentru personalul din afara operatorului economic'
  ),
  fireDocument('ce7f8a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f', 'fire_site_sheet', 'Fișa obiectivului'),
];

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

installFetchMock();

describe('client fire-safety documents', () => {
  it('is a section of the client right after the SSM documents, with a set of its own', async () => {
    mockApi();
    mount();

    expect(await screen.findByTestId('fire-safety-documents-page')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Documentație SU');
    expect(screen.getAllByTestId('client-section-previous')[0]!.textContent).toBe(
      'Documentație SSM'
    );
    expect((await screen.findByTestId('documents-hint')).textContent).toBe(
      'Generează documentația ca să obții deciziile, instrucțiunile proprii, tematica de instruire, testele, registrele și celelalte documente SU, completate cu datele clientului. Dosarele de mai jos arată ce va cuprinde: 32 de documente în 7 secțiuni.'
    );
    expect(screen.getByTestId('documents-empty')).toBeTruthy();
    expect(screen.getByTestId('documents-generate').textContent).toContain(
      'Generează documentația'
    );
    const [list] = requests('/documents');
    expect(list!.url.searchParams.get('set')).toBe('fire_safety');
  });

  it('leaves the SSM tab to its own set', async () => {
    mockApi({ ssmItems: [ssmReport], fireItems: [registers] });
    mount(`/clienti/${clientId}/documente-ssm`);

    expect((await screen.findAllByTestId('pack-folder')).length).toBeGreaterThan(0);
    expect(screen.getByTestId('pack-total').textContent).toBe('27 de documente în 15 secțiuni');
    expect(screen.queryByText(/Registre și formulare SU/)).toBeNull();
    expect(requests('/documents').map(({ url }) => url.search)).toEqual(['']);
  });

  it('lists the whole binder before anything is generated, as what it will hold', async () => {
    mockApi();
    mount();

    const entries = await screen.findAllByTestId('pack-folder');
    expect(entries.map((entry) => entry.textContent)).toEqual([
      '1Decizii interne10 documenteNegenerate',
      '2Instrucțiuni proprii în domeniul situațiilor de urgență2 documenteNegenerate',
      '3Tematica și graficul de instruire3 documenteNegenerate',
      '4Teste de verificare a cunoștințelor3 documenteNegenerate',
      '5Mijloace de apărare și organizarea la locul de muncă4 documenteNegenerate',
      '6Registre și formulare SU8 documenteNegenerate',
      '7Documente pentru inspectorat2 documenteNegenerate',
    ]);
    expect(screen.queryByTestId('pack-header')).toBeNull();
    expect(screen.queryByTestId('pack-bar')).toBeNull();
    expect(screen.queryByTestId('pack-section')).toBeNull();
    expect(screen.queryByTestId('document-row')).toBeNull();
  });

  it('shows a document not generated yet, muted and inert', async () => {
    mockApi({ fireItems: [registers] });
    mount();
    const user = userEvent.setup();

    await openSection(user, '6');
    const missing = within(shownSection()).getAllByTestId('document-missing');
    expect(missing.map((row) => row.textContent)).toEqual([
      '6.0Copertă – Registrele de evidență în domeniul situațiilor de urgențăNegenerat—',
      '6.2Permis de lucru cu focNegenerat—',
      '6.3Registru de control pentru instalațiile de apărare împotriva incendiilorNegenerat—',
      '6.4Registru de evidență a controlului stingătoarelor de incendiuNegenerat—',
      '6.5Graficul și raportul exercițiilor de intervenție și evacuareNegenerat—',
      '6.6Raport de control propriuNegenerat—',
      '6.7Proces-verbal de instructaj pentru personalul din afara operatorului economicNegenerat—',
    ]);
    expect(shownRows().map((row) => row.getAttribute('data-testid'))).toEqual([
      'document-missing',
      'document-row',
      'document-missing',
      'document-missing',
      'document-missing',
      'document-missing',
      'document-missing',
      'document-missing',
    ]);
    expect(
      within(missing[1]!)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
    ).toEqual(['6.2Permis de lucru cu foc', 'Negenerat', '—', '']);
    for (const row of missing) {
      expect(within(row).queryByRole('link')).toBeNull();
      expect(within(row).queryByRole('button')).toBeNull();
      expect(within(row).queryByTestId('document-actions')).toBeNull();
      expect(row.querySelector('td')!.className).toContain('text-muted-foreground');
    }
    expect(await summaryOf('6')).toBe('0 din 8 emise · 7 negenerate');

    await openSection(user, '1');
    expect(shownRows().map((row) => [row.getAttribute('data-testid'), titleOf(row)])).toEqual([
      ['document-missing', 'Copertă – Deciziile interne în domeniul situațiilor de urgență'],
      ['document-missing', 'Decizia privind organizarea apărării împotriva incendiilor'],
      ['document-missing', 'Decizia privind instruirea în domeniul situațiilor de urgență'],
      ['document-missing', 'Decizia privind lucrul cu foc deschis'],
      ['document-missing', 'Decizia privind fumatul'],
      ['document-missing', 'Decizia privind cadrul tehnic PSI'],
      ['document-missing', 'Decizia privind instrucțiunile de apărare împotriva incendiilor'],
      ['document-missing', 'Decizia privind colectarea deșeurilor'],
      ['document-missing', 'Decizia privind perioadele caniculare și sezonul rece'],
      ['document-missing', 'Decizia privind controlul propriu'],
    ]);

    await openSection(user, '2');
    expect(shownRows().map((row) => [row.getAttribute('data-testid'), titleOf(row)])).toEqual([
      ['document-missing', 'Copertă – Instrucțiunile proprii în domeniul situațiilor de urgență'],
      ['document-missing', 'Instrucțiuni proprii în domeniul situațiilor de urgență'],
    ]);

    await openSection(user, '3');
    expect(
      within(shownSection())
        .getAllByTestId('document-missing')
        .map((row) => titleOf(row))
    ).toEqual([
      'Copertă – Tematica de instruire în domeniul situațiilor de urgență',
      'Tematica de instruire în domeniul situațiilor de urgență',
      'Graficul anual de instruire în domeniul situațiilor de urgență',
    ]);
    expect(screen.queryByTestId('documents-hint')).toBeNull();
    await showFolders();
    expect((await screen.findByTestId('documents-generate')).textContent).toContain(
      'Generează documentele lipsă'
    );
  });

  it("leaves the documents required from ten employees out of a smaller client's binder, but not the schedules", async () => {
    mockApi({
      fireItems: [registers],
      currentEmployeeCount: 6,
      notApplicable: [
        'fire_decision_seasons',
        'fire_decision_control',
        'fire_installation_register',
        'fire_site_sheet',
        'fire_annual_report',
      ],
    });
    mount();
    const user = userEvent.setup();

    expect(
      (await screen.findAllByTestId('pack-folder')).map(
        (entry) => entry.firstElementChild?.textContent
      )
    ).toEqual(['1', '2', '3', '4', '5', '6']);
    await openSection(user, '1');
    expect(shownRows().map((row) => titleOf(row))).not.toContain(
      'Decizia privind perioadele caniculare și sezonul rece'
    );
    expect(shownRows()).toHaveLength(8);

    await openSection(user, '5');
    expect(shownRows().map((row) => titleOf(row))).toEqual([
      'Lista mijloacelor de apărare împotriva incendiilor',
      'Organizarea apărării împotriva incendiilor la locul de muncă',
      'Lista substanțelor periculoase',
      'Graficele de întreținere și verificare',
    ]);

    await openSection(user, '6');
    expect(shownRows().map((row) => row.getAttribute('data-testid'))).toEqual([
      'document-missing',
      'document-row',
      'document-missing',
      'document-missing',
      'document-missing',
      'document-missing',
      'document-missing',
    ]);

    await showFolders();
    await user.click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId('generate-headcount')).textContent).toBe(
      '6 lucrători în lista clientului, așa că decizia privind perioadele caniculare și sezonul rece, decizia privind controlul propriu și fișa obiectivului nu se generează. Se cer de la 10 lucrători. Registrul de control pentru instalații nu se generează: la punctele de lucru din documentație clientul nu are instalații de detectare, semnalizare, stingere sau evacuare a fumului.'
    );
  });

  it('says that the documents required from ten employees stay once they exist, and that the installation register follows the installations', async () => {
    const control = fireDocument(
      'bd6e7f9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
      'fire_decision_control',
      'Decizia privind controlul propriu'
    );
    mockApi({
      fireItems: [registers, control],
      currentEmployeeCount: 9,
      notApplicable: ['fire_decision_seasons', 'fire_site_sheet'],
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId('generate-headcount')).textContent).toBe(
      '9 lucrători în lista clientului, așa că decizia privind perioadele caniculare și sezonul rece și fișa obiectivului nu se generează. Se cer de la 10 lucrători. Decizia privind controlul propriu există deja și rămâne în documentație, deși se cere doar de la 10 lucrători. Registrul de control pentru instalații se generează, fiindcă la punctele de lucru din documentație clientul are instalații de detectare, semnalizare, stingere sau evacuare a fumului.'
    );
  });

  it('does not warn about what the SSM set leaves out from 50 employees', async () => {
    mockApi({ fireItems: [registers], currentEmployeeCount: 60 });
    mount();
    await showFolders();
    await userEvent.setup().click(await screen.findByTestId('documents-generate'));
    await screen.findByTestId('generate-headcount');
    expect(screen.queryByTestId('generate-from-fifty-workers')).toBeNull();
  });

  it('opens the section named in the address', async () => {
    mockApi({ fireItems: [registers] });
    mount(`${firePath}?section=tests`);

    expect((await screen.findByTestId('pack-section-title')).textContent).toBe(
      'Teste de verificare a cunoștințelor'
    );
    expect(screen.queryByTestId('pack-folders')).toBeNull();
    expect(screen.getByTestId('pack-section-position').textContent).toBe('Secțiunea 4 din 7');
    expect(shownRows().map((row) => row.querySelector('td')!.textContent)).toEqual([
      '4.0Copertă – Testele de verificare a cunoștințelor',
      '4.1Test la angajare',
      '4.2Test anual',
    ]);
    expect(shownRows().map((row) => titleOf(row))).toEqual([
      'Copertă – Testele de verificare a cunoștințelor',
      'Test la angajare',
      'Test anual',
    ]);
  });

  it('offers only another half-year of the dated documents once every built document exists', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-06T10:00:00') });
    mockApi({ fireItems: [...allBuilt, report2026] });
    mount();
    const user = userEvent.setup();

    await openSection(user, '6');
    expect(await within(shownSection()).findAllByTestId('document-row')).toHaveLength(8);
    expect(screen.queryByTestId('document-missing')).toBeNull();
    expect(await Promise.all(['1', '2', '3', '4', '5', '6', '7'].map(summaryOf))).toEqual([
      '0 din 10 emise',
      '0 din 2 emise',
      '0 din 3 emise',
      '0 din 3 emise',
      '0 din 4 emise',
      '0 din 8 emise',
      '0 din 2 emise',
    ]);
    expect(screen.getByTestId('documents-generate').textContent).toBe(
      'Generează pentru alt semestru'
    );
    expect(screen.queryByTestId('documents-hint')).toBeNull();
  });

  it('lists the registers and forms in the order of the binder, under its number', async () => {
    const extra = fireDocument(
      '8a3b4c9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
      'fire_evacuation_plan',
      'Planul de evacuare'
    );
    mockApi({ fireItems: [permit, extra, registers, cover] });
    const runtime = mount();
    const user = userEvent.setup();

    const entries = await screen.findAllByTestId('pack-folder');
    expect(entries.map((entry) => entry.textContent).slice(5)).toEqual([
      '6Registre și formulare SU8 documente0 din 8 emise5 negenerate',
      '7Documente pentru inspectorat2 documenteNegenerate',
      'Alte documente SU1 documentCiornă',
    ]);
    await openSection(user, '6');
    const rows = within(shownSection()).getAllByTestId('document-row');
    expect(rows.map((row) => within(row).getByTestId('document-title').textContent)).toEqual([
      'Copertă registre SU',
      'Registre SU',
      'Permis de lucru cu foc',
    ]);
    expect(rows[1]!.textContent).not.toContain('Decizia nr.');
    expect(within(rows[1]!).getByTestId('document-title').getAttribute('href')).toBe(
      `${firePath}/${registersId}`
    );
    expect(runtime.router.history.location.search).toBe('?section=registers');
  });

  it('asks only for what the set prints, each row leading to its field', async () => {
    mockApi({
      readiness: {
        ready: false,
        missing: [
          'provider.legalName',
          'provider.fireSafetyTechnician',
          'provider.fireSafetyTechnicianCertificate',
          'client.representativeName',
          'client.representativeRole',
        ],
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId('generate-missing-count')).textContent).toBe(
      '5 date de completat'
    );
    const places = screen.getAllByTestId('generate-missing-place');
    expect(places.map((place) => within(place).getByRole('heading').textContent)).toEqual([
      'Datele organizației',
      'Firmă și puncte de lucru',
    ]);
    const rows = screen.getAllByTestId('generate-missing-row');
    expect(rows.map((row) => [row.textContent, row.getAttribute('href')])).toEqual([
      ['Denumirea legală', '/organizatie/date-firma?focus=legal-name'],
      [
        'Cadrul tehnic PSINumele lui apare pe documentele SU.',
        '/organizatie/abilitari?focus=fire-safety-technician',
      ],
      [
        'Certificatul cadrului tehnic PSIDecizia de numire a cadrului tehnic PSI îl tipărește.',
        '/organizatie/abilitari?focus=fire-safety-technician',
      ],
      [
        'Numele reprezentantului legal',
        `/clienti/${clientId}/detalii?focus=legal-representative-name`,
      ],
      [
        'Funcția reprezentantului legal',
        `/clienti/${clientId}/detalii?focus=legal-representative-role`,
      ],
    ]);
    expect(screen.queryByTestId('generate-submit')).toBeNull();
    const [asked] = requests('/documents/readiness');
    expect(asked!.url.searchParams.get('set')).toBe('fire_safety');
  });

  it('comes back to the SU form using the bar after a save', async () => {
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
    await user.type(role, 'Administrator');
    await user.click(screen.getByTestId('legal-representative-save'));
    await user.click(await screen.findByRole('button', { name: 'Înapoi la generare' }));

    expect(await screen.findByTestId('generate-documents-dialog')).toBeTruthy();
    await waitFor(() => expect(runtime.router.state.location.pathname).toBe(firePath));
  });

  it('omits numbering for another half-year alone', async () => {
    mockApi({
      fireItems: [report2026],
      notApplicable: fireSafetyDocumentTypeKeys.filter((key) => key !== 'fire_annual_report'),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('documents-generate'));
    await screen.findByTestId('generate-period');
    expect(screen.queryByText('Numărul primei decizii SU')).toBeNull();
    await user.click(screen.getByTestId('generate-submit'));
    await waitFor(() => expect(requests('/documents/generate', 'POST')).toHaveLength(1));
    expect(
      JSON.parse(String(requests('/documents/generate', 'POST')[0]!.init?.body))
    ).not.toHaveProperty('firstDecisionNumber');
  });

  it('shows the sequence of a numbered decision read-only for later SU decisions', async () => {
    mockApi({
      fireItems: [{ ...permit, typeKey: 'fire_decision_waste', decisionNumber: 18 }],
      lastGeneration: { issueDate: '2026-01-19', firstDecisionNumber: 1 },
    });
    mount();
    await userEvent.click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId('generate-locked-number')).textContent).toBe('12');
    expect(screen.queryByTestId('generate-first-number')).toBeNull();
  });

  it('keeps the previous number editable after only a report and a failed decision', async () => {
    mockApi({
      fireItems: [
        report2026,
        { ...permit, typeKey: 'fire_decision_training', decisionNumber: 18, draft: null },
      ],
      lastGeneration: { issueDate: '2026-01-19', firstDecisionNumber: 7 },
      notApplicable: fireSafetyDocumentTypeKeys.filter(
        (key) => key !== 'fire_decision_training' && key !== 'fire_annual_report'
      ),
    });
    mount();
    await userEvent.click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId<HTMLInputElement>('generate-first-number')).value).toBe('7');
  });

  it('refreshes readiness on a substances conflict and retires the shortcut', async () => {
    mockApi({ readiness: { ready: false, missing: ['fire.substances'] } });
    const answer = fetchMock.getMockImplementation()!;
    let listed = false;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).endsWith('/fire-substances/state')) {
        listed = true;
        return Response.json(
          { error: 'conflict', message: 'listed', reason: 'substances_listed' },
          { status: 409 }
        );
      }
      if (listed && new URL(String(input)).pathname.endsWith('/documents/readiness')) {
        return Response.json({
          ready: false,
          missing: ['fire.substances'],
          currentEmployeeCount: 12,
          hints: [],
          undecidedJobPositions: [],
          incompleteFireSubstances: [{ id: 'one', name: 'Diluant', missing: ['quantity'] }],
        });
      }
      return answer(input, init);
    });
    mount();
    await userEvent.click(await screen.findByTestId('documents-generate'));
    await userEvent.click(await screen.findByText('Nu se utilizează substanțe periculoase'));
    await screen.findByText('Clientul are deja substanțe periculoase în listă.');
    await screen.findByText(/Diluant/);
    expect(screen.queryByText('Nu se utilizează substanțe periculoase')).toBeNull();
  });

  it('saves the smoking rule and absence of dangerous substances separately', async () => {
    mockApi({ readiness: { ready: false, missing: ['fire.smokingPolicy', 'fire.substances'] } });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('documents-generate'));
    await user.click(await screen.findByText('Interzis în toată unitatea'));
    expect(JSON.parse(String(requests('/fire-safety', 'PATCH')[0]!.init?.body))).toEqual({
      smokingPolicy: 'forbidden_everywhere',
      smokingPlace: null,
    });
    const none = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Nu se utilizează substanțe periculoase',
    });
    await waitFor(() => expect(none.disabled).toBe(false));
    await user.click(none);
    expect(JSON.parse(String(requests('/fire-substances/state', 'PUT')[0]!.init?.body))).toEqual({
      state: 'none',
    });
  });

  it('generates with the issue date and the number of the first SU decision', async () => {
    mockApi({ fireItems: [permit] });
    mount();
    const user = userEvent.setup();

    const open = await screen.findByTestId('documents-generate');
    expect(open.textContent).toContain('Generează documentele lipsă');
    await user.click(open);
    expect(await screen.findByTestId('generate-issue-date')).toBeTruthy();
    const number = screen.getByTestId<HTMLInputElement>('generate-first-number');
    expect(number.value).toBe('1');
    expect(screen.getByText('Numărul primei decizii SU')).toBeTruthy();
    const period = screen.getByTestId<HTMLInputElement>('generate-period');
    const half = screen.getByTestId<HTMLSelectElement>('generate-period-half');
    const today = new Date();
    expect(period.value).toBe(String(today.getFullYear()));
    expect(half.value).toBe(today.getMonth() < 6 ? '1' : '2');
    expect(screen.getByTestId('generate-headcount').textContent).toBe(
      '12 lucrători în lista clientului, așa că se generează și decizia privind perioadele caniculare și sezonul rece, decizia privind controlul propriu, registrul de control pentru instalații și fișa obiectivului.'
    );

    await user.clear(number);
    await user.type(number, '9992');
    await user.click(screen.getByTestId('generate-submit'));
    expect((await screen.findByTestId('generate-first-number-error')).textContent).toContain(
      'Introdu un număr între 1 și 9991.'
    );
    expect(requests('/documents/generate', 'POST')).toHaveLength(0);

    await user.clear(number);
    await user.type(number, '4');
    await user.clear(period);
    await user.type(period, '1999');
    await user.click(screen.getByTestId('generate-submit'));
    expect((await screen.findByTestId('generate-period-error')).textContent).toContain(
      'Introdu un an între 2000 și 2100.'
    );
    await user.clear(period);
    await user.type(period, '2025');
    await user.selectOptions(half, '2');
    await user.click(screen.getByTestId('generate-submit'));
    expect(await screen.findByText('Au fost generate 2 documente.')).toBeTruthy();
    const [call] = requests('/documents/generate', 'POST');
    expect(call!.url.searchParams.get('set')).toBe('fire_safety');
    expect(JSON.parse(String(call!.init?.body))).toMatchObject({
      firstDecisionNumber: 4,
      period: 20252,
    });
  });

  it('leads each gap in the client data of the set to the field that fills it', async () => {
    mockApi({
      readiness: {
        ready: false,
        missing: [
          'fire.trainingSchedule',
          'fire.smokingPolicy',
          'fire.waste',
          'responsible.workplace_manager',
          'responsible.fire_safety_coordinator',
          'responsible.fire_intervention_leader',
          'positions.any',
          'fire.workplaces',
          'fire.equipment',
          'fire.substances',
        ],
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    expect((await screen.findByTestId('generate-missing-count')).textContent).toBe(
      '10 date de completat'
    );
    const rows = screen.getAllByTestId('generate-missing-row');
    expect(rows.at(-1)!.textContent).toBe(
      'Cel puțin un post de lucruDecizia privind instruirea în domeniul situațiilor de urgență enumeră posturile de lucru ale clientului.'
    );
    const client = `/clienti/${clientId}`;
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      `${client}/detalii?focus=workplace-fire-data`,
      `${client}/mijloace-de-aparare?focus=fire-equipment`,
      `${client}/mijloace-de-aparare?focus=fire-substances`,
      `${client}/instruire?focus=fire-training-schedule`,
      `${client}/instruire?focus=fire-smoking`,
      `${client}/instruire?focus=fire-waste`,
      `${client}/instruire?focus=workplace-manager`,
      `${client}/instruire?focus=fire-safety-coordinator`,
      `${client}/instruire?focus=fire-intervention-leader`,
      `${client}/posturi?focus=add-position`,
    ]);
    expect(screen.queryByTestId('generate-first-number')).toBeNull();
  });

  it('says so when the templates of the set are not available yet', async () => {
    mockApi({
      generate: () =>
        Response.json(
          {
            error: 'service_unavailable',
            message: 'The document templates are not available yet.',
          },
          { status: 503 }
        ),
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('documents-generate'));
    await user.click(await screen.findByTestId('generate-submit'));
    expect((await screen.findByTestId('generate-error')).textContent).toBe(
      'Documentele SU nu pot fi generate încă: șabloanele lor nu sunt disponibile. Nu a fost generat niciun document.'
    );
  });

  it('opens a document in the editor and goes back to the SU tab, at its section', async () => {
    mockApi({ fireItems: [cover, registers] });
    const runtime = mount();
    const user = userEvent.setup();

    await openSection(user, '6');
    const [, title] = await screen.findAllByTestId('document-title');
    await user.click(title!);
    await waitFor(() =>
      expect(screen.getByTestId('editor-frame').getAttribute('data-ready')).toBe('true')
    );
    const back = screen.getByTestId('editor-back');
    expect(back.getAttribute('aria-label')).toBe('Înapoi');
    expect(back.textContent).toBe('');
    await user.click(back);

    await screen.findAllByTestId('document-row');
    expect(runtime.router.history.location.pathname).toBe(firePath);
    expect(runtime.router.history.location.search).toBe('?section=registers');
    expect(runtime.router.history.length).toBe(3);
  });

  it('finds a document opened directly in the SU list, and links back to its section', async () => {
    mockApi({ fireItems: [cover, registers] });
    const runtime = mount(`${firePath}/${registersId}`);
    const user = userEvent.setup();

    await waitFor(() =>
      expect(screen.getByTestId('editor-frame').getAttribute('data-ready')).toBe('true')
    );
    expect(
      requests('/documents').every(({ url }) => url.searchParams.get('set') === 'fire_safety')
    ).toBe(true);
    const back = screen.getByTestId('editor-back');
    expect(back.getAttribute('aria-label')).toBe('Înapoi la documentația SU');
    await user.click(back);
    await screen.findAllByTestId('document-row');
    expect(runtime.router.history.location.pathname).toBe(firePath);
    expect(runtime.router.history.location.search).toBe('?section=registers');
  });

  it('lists the newest half-year of a dated document, the earlier ones folded under it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-06T10:00:00') });
    mockApi({ fireItems: [report2026, report2025] });
    mount();
    const user = userEvent.setup();

    await openSection(user, '7');
    const rows = () => within(shownSection()).getAllByTestId('document-row');
    expect(rows().map((row) => within(row).getByTestId('document-title').textContent)).toEqual([
      'Raport de evaluare, semestrul II 2026',
    ]);
    const toggle = within(shownSection()).getByTestId('document-earlier-toggle');
    expect(toggle.textContent).toBe('Semestrele anterioare (1)');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const [, earlier] = rows();
    expect(within(earlier!).getByTestId('document-title').textContent).toBe(
      'Raport de evaluare, semestrul I 2026'
    );
    expect(within(earlier!).getByTestId('document-issued').textContent).toBe('Emis · rev. 1');
    await user.click(within(earlier!).getByTestId('document-actions'));
    expect(await screen.findByTestId('document-download-issued')).toBeTruthy();
    expect(screen.queryByTestId('document-download-draft')).toBeNull();
  });

  it('leaves the report to make once a half-year has ended without one, the older ones folded under it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-06T10:00:00') });
    mockApi({
      fireItems: [...allBuilt, { ...report2026, period: 20252 }, { ...report2025, period: 20251 }],
    });
    mount();
    const user = userEvent.setup();

    await openSection(user, '7');
    const missing = await within(shownSection()).findByTestId('document-missing');
    expect(within(missing).getByTestId('document-missing-title').textContent).toBe(reportTitle);
    const reportTitles = () =>
      within(shownSection())
        .queryAllByTestId('document-row')
        .map((row) => within(row).getByTestId('document-title').textContent)
        .filter((title) => title?.startsWith('Raport de evaluare'));
    expect(reportTitles()).toEqual([]);
    const toggle = within(shownSection()).getByTestId('document-earlier-toggle');
    expect(toggle.textContent).toBe('Semestrele anterioare (2)');

    await user.click(toggle);
    expect(reportTitles()).toEqual([
      'Raport de evaluare, semestrul II 2025',
      'Raport de evaluare, semestrul I 2025',
    ]);
    await showFolders();
    expect(screen.getByTestId('documents-generate').textContent).toBe(
      'Generează documentele lipsă'
    );
  });

  it('generates nothing for an archived client', async () => {
    mockApi({ client: { ...sampleClient, archivedAt: '2026-09-18T10:00:00+00:00' } });
    mount();

    expect((await screen.findByTestId('documents-hint')).textContent).toBe(
      'Clientul este arhivat, așa că nu i se mai generează documente.'
    );
    expect(screen.getByTestId('documents-empty')).toBeTruthy();
    expect(screen.queryByTestId('pack-folders')).toBeNull();
    expect(screen.queryByTestId('documents-generate')).toBeNull();
  });
});

describe('fireSafetyHeadcountRule', () => {
  it('says only the count from ten employees once every document required from ten exists', () => {
    expect(
      fireSafetyHeadcountRule(
        12,
        [
          'fire_decision_seasons',
          'fire_decision_control',
          'fire_installation_register',
          'fire_site_sheet',
        ],
        []
      )
    ).toBe('12 lucrători în lista clientului.');
  });

  it('says nothing of an existing installation register under ten, which may follow the installations', () => {
    expect(fireSafetyHeadcountRule(4, ['fire_installation_register', 'fire_site_sheet'], [])).toBe(
      '4 lucrători în lista clientului, așa că decizia privind perioadele caniculare și sezonul rece și decizia privind controlul propriu nu se generează. Se cer de la 10 lucrători. Fișa obiectivului există deja și rămâne în documentație, deși se cere doar de la 10 lucrători.'
    );
  });
});

it('links to this client’s plans and offers the PDF archive before the first issued document', async () => {
  mockApi({ planItems: [{ id: crypto.randomUUID() }] });
  mount();
  const link = await screen.findByRole('link', { name: 'Vezi planurile' });
  expect(link.getAttribute('href')).toBe('/planuri-de-evacuare?client=' + clientId);
  expect(await screen.findByRole('button', { name: 'Descarcă arhiva PDF' })).toBeTruthy();
  expect(screen.getByTestId('documents-generate')).toBeTruthy();
});

describe('evacuation plan suggestions', () => {
  const site = {
    id: crypto.randomUUID(),
    kind: 'fixed_space',
    officeHasActivity: true,
    currentEmployeeCount: 31,
  };
  it('suggests checking occupancy at an uncovered workplace without blocking SU generation', async () => {
    mockApi({
      sites: [site],
      planItems: [{ id: crypto.randomUUID(), workplaceId: crypto.randomUUID() }],
    });
    mount();
    expect(await screen.findByText(/Verifică dacă pe un nivel/)).toBeTruthy();
    expect(screen.getByTestId('documents-generate').hasAttribute('disabled')).toBe(false);
  });
  it('prompts accommodation providers even at low headcount and opens the client wizard', async () => {
    mockApi({
      client: { ...sampleClient, caenCode: '5520' },
      sites: [{ ...site, currentEmployeeCount: 1 }],
    });
    mount();
    expect(await screen.findByText(/fiecare cameră de cazare/)).toBeTruthy();
    const href = screen.getByRole('link', { name: 'Adaugă plan' }).getAttribute('href')!;
    const search = new URL(href, 'http://localhost').searchParams;
    expect(search.get('client')).toBe(clientId);
    expect(search.get('add')).toBe('true');
  });
  it('keeps creation available at 30 workers without treating that count as occupancy', async () => {
    mockApi({ sites: [{ ...site, currentEmployeeCount: 30 }] });
    mount();
    expect(await screen.findByRole('link', { name: 'Adaugă plan' })).toBeTruthy();
    expect(screen.queryByText(/Verifică dacă pe un nivel/)).toBeNull();
  });
  it('stops prompting after a plan has been added for the workplace', async () => {
    mockApi({ sites: [site], planItems: [{ id: crypto.randomUUID(), workplaceId: site.id }] });
    mount();
    expect(await screen.findByRole('link', { name: 'Vezi planurile' })).toBeTruthy();
    expect(screen.queryByText(/Verifică dacă pe un nivel/)).toBeNull();
  });
});
