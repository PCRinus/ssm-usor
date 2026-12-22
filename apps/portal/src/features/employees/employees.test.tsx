import '@/test/api-mock';

import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getPortalEmployeeTrainingSheetLink,
  type PortalClientEmployeesResponseItemsItem,
  type PortalSignatureRequestsResponseItemsItem,
  useGetPortalEmployeeTrainingSheets,
  useGetPortalMe,
  useListPortalClientEmployees,
  useListPortalClientSignatureRequests,
  useListPortalEmployeeTrainingRecords,
  useListPortalSignatureRequests,
} from '@/api/generated/api';
import {
  disposeRuntimes,
  fakeAuthClient,
  fakeSession,
  mockFailure,
  mockQuery,
  mountPortal,
  participation,
  portalMe,
  readySheets,
  recordSlot,
  stubEmployeePortal,
  testStatus,
  trainingRecords,
  trainingStatus,
} from '@/test/portal';

type Worker = PortalClientEmployeesResponseItemsItem;
type SignatureRequest = PortalSignatureRequestsResponseItemsItem;

const danId = '6f0c3e43-0c1b-4f4b-8a1e-0000000000e2';
const evaId = '6f0c3e43-0c1b-4f4b-8a1e-0000000000e3';
const danPage = `/angajati/${danId}`;
const [periodic, introductory] = trainingRecords().items;
const danRecordPage = `${danPage}/instruiri/${periodic!.id}`;

const worker = (id: string, name: string, overrides: Partial<Worker> = {}): Worker => ({
  id,
  lastName: name.split(' ')[0]!,
  firstName: name.split(' ')[1]!,
  position: 'Șofer',
  workplace: 'Depozit',
  training: { ssm: trainingStatus(), su: trainingStatus() },
  tests: {
    ssm: testStatus({ state: 'passed', lastPassedOn: '2026-03-02' }),
    su: testStatus({ state: 'passed', lastPassedOn: '2026-03-02' }),
  },
  ...overrides,
});

const dan = worker(danId, 'Ionescu Dan');

const signature = (overrides: Partial<SignatureRequest> = {}): SignatureRequest => ({
  id: 'request-1',
  kind: 'training_record',
  label: 'Instruire periodică SSM · 12.09.2026',
  slot: 'trainee',
  issuedAt: '2026-10-17T08:00:00Z',
  signerName: 'Ionescu Dan',
  employee: { id: danId, lastName: 'Ionescu', firstName: 'Dan' },
  record: {
    ...periodic!,
    employee: { id: danId, lastName: 'Ionescu', firstName: 'Dan' },
  } as SignatureRequest['record'],
  testSheet: null,
  agreement: { state: 'generated', employeeSignedAt: null, employerSignedAt: null },
  ...overrides,
});

const trainerSignature = signature({
  id: 'request-2',
  slot: 'trainer',
  signerName: 'Radu Stan',
});

const testSheetSignature = signature({
  id: 'request-3',
  kind: 'test_sheet',
  slot: 'examiner',
  signerName: 'Ana Ionescu',
  record: null,
  testSheet: {
    id: 'sheet-1',
    resultId: 'result-1',
    domain: 'su',
    test: 'hiring',
    code: 'TASU',
    title: 'Test de verificare a cunoștințelor la angajare (TASU)',
    takenOn: '2026-10-21',
    score: 8,
    total: 10,
    examiner: { name: 'Ana Ionescu', jobTitle: 'Inspector SSM' },
  },
});

const waitingRecords = trainingRecords({
  items: [
    {
      ...periodic!,
      slots: [
        recordSlot('trainee', { state: 'pending' }),
        recordSlot('trainer', { state: 'pending' }),
      ],
    },
    introductory!,
  ],
});

const signedIn = () => fakeAuthClient(fakeSession());

const onDesktop = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(width >= 64rem)',
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

beforeEach(() => {
  stubEmployeePortal();
  mockQuery(
    useGetPortalMe,
    portalMe(participation({ kind: 'client_administrator', employeeId: null }))
  );
  mockQuery(useListPortalClientEmployees, { items: [dan] });
  mockQuery(useListPortalEmployeeTrainingRecords, trainingRecords());
  mockQuery(useGetPortalEmployeeTrainingSheets, readySheets());
});

afterEach(() => {
  disposeRuntimes();
  vi.unstubAllGlobals();
});

describe('Lucrători', () => {
  const overdue = (dueOn: string) => trainingStatus({ state: 'overdue', dueOn });
  const due = (dueOn: string) => trainingStatus({ state: 'due', dueOn });
  const untrained = trainingStatus({ state: 'untrained', dueOn: null });
  const crew = [
    worker('current', 'Albu Ion'),
    worker('waiting', 'Barbu Ion'),
    worker('test', 'Cernea Ion', {
      tests: { ssm: testStatus({ state: 'pending', awaitingTest: 'hiring' }), su: testStatus() },
    }),
    worker('due', 'Dinu Ion', {
      training: { ssm: due('2027-01-08'), su: due('2027-01-05') },
    }),
    worker('untrained', 'Enache Ion', { training: { ssm: untrained, su: untrained } }),
    worker('overdue', 'Florea Ion', {
      training: { ssm: overdue('2026-11-30'), su: overdue('2026-11-30') },
    }),
    worker('overdue-longer', 'Grosu Ion', {
      training: { ssm: overdue('2025-03-01'), su: due('2027-01-08') },
    }),
  ];
  const ofBarbu = { employee: { id: 'waiting', lastName: 'Barbu', firstName: 'Ion' } };

  it('puts what must be solved first, the worst on top, and says what it is', async () => {
    mockQuery(useListPortalClientEmployees, { items: crew });
    mockQuery(useListPortalClientSignatureRequests, {
      items: [signature(ofBarbu), { ...trainerSignature, ...ofBarbu }],
    });
    mountPortal(signedIn(), '/angajati');

    const rows = within(await screen.findByTestId('employees-to-solve')).getAllByTestId(
      'employee-row'
    );
    const lines = rows.map((row) => {
      const line = within(row).getByTestId('employee-attention');
      return [row.getAttribute('href'), line.dataset.tone, line.textContent];
    });
    expect(lines).toEqual([
      [
        '/angajati/overdue-longer',
        'danger',
        'SSM depășită din 1 martie 2025, SU până la 8 ianuarie',
      ],
      ['/angajati/overdue', 'danger', 'SSM și SU depășite din 30 noiembrie 2026'],
      ['/angajati/untrained', 'warning', 'Fără instruire SSM și SU'],
      ['/angajati/due', 'warning', 'SU până la 5 ianuarie, SSM până la 8 ianuarie'],
      ['/angajati/test', 'warning', 'Are de susținut testul SSM'],
      ['/angajati/waiting', 'warning', 'SSM de semnat, așteaptă semnătura: Radu Stan (instructor)'],
    ]);

    const rest = screen.getByTestId('employees-up-to-date');
    expect(within(rest).getByRole('heading').textContent).toBe('La zi');
    expect(
      within(rest)
        .getAllByTestId('employee-row')
        .map((row) => row.textContent)
    ).toEqual(['Albu IonȘofer, Depozit']);
  });

  it('counts the signatures of an area the line already names', async () => {
    mockQuery(useListPortalClientEmployees, {
      items: [{ ...dan, training: { ssm: overdue('2026-11-30'), su: trainingStatus() } }],
    });
    mockQuery(useListPortalClientSignatureRequests, { items: [signature()] });
    mountPortal(signedIn(), '/angajati');
    expect((await screen.findByTestId('employee-attention')).textContent).toBe(
      'SSM depășită din 30 noiembrie 2026, una de semnat'
    );
  });

  it('says when the signature that waits is the reader’s own', async () => {
    mockQuery(useListPortalClientSignatureRequests, { items: [trainerSignature] });
    mockQuery(useListPortalSignatureRequests, { items: [trainerSignature] });
    mountPortal(signedIn(), '/angajati');
    expect((await screen.findByTestId('employee-attention')).textContent).toBe(
      'Așteaptă semnătura ta'
    );
  });

  it('lists the workers without the signatures it cannot read, and claims nothing about them', async () => {
    mockFailure(useListPortalClientSignatureRequests, 500, { items: [signature()] });
    mountPortal(signedIn(), '/angajati');

    const notice = await screen.findByTestId('signatures-unread');
    expect(notice.textContent).toContain('Nu am putut verifica ce semnături mai așteaptă.');
    expect(screen.queryByTestId('employees-to-solve')).toBeNull();
    const rest = screen.getByTestId('employees-up-to-date');
    expect(within(rest).getByRole('heading').textContent).toBe('Cu instruirea la zi');
    expect(rest.textContent).toContain('Ionescu Dan');

    const own = vi.mocked(useListPortalSignatureRequests).mock.results.at(-1)!.value.refetch;
    const firm = vi.mocked(useListPortalClientSignatureRequests).mock.results.at(-1)!.value.refetch;
    await userEvent.click(within(notice).getByRole('button'));
    expect(firm).toHaveBeenCalledOnce();
    expect(own).not.toHaveBeenCalled();
  });

  it('says the list could not be read, also when an older one is still known', async () => {
    mockFailure(useListPortalClientEmployees, 500, { items: [dan] });
    mountPortal(signedIn(), '/angajati');
    expect((await screen.findByRole('alert')).textContent).toContain('Nu am putut încărca pagina.');
    expect(screen.queryByTestId('employee-row')).toBeNull();
    expect(screen.queryByTestId('employees-search')).toBeNull();
  });

  it('says when the firm has no workers yet', async () => {
    mockQuery(useListPortalClientEmployees, { items: [] });
    mountPortal(signedIn(), '/angajati');
    expect((await screen.findByTestId('employees-empty')).textContent).toBe(
      'Niciun lucrător înregistrat încă.'
    );
    expect(screen.queryByTestId('employees-search')).toBeNull();
  });

  it('finds a worker by name, without diacritics', async () => {
    mockQuery(useListPortalClientEmployees, {
      items: [dan, worker('a', 'Țăran Ștefan'), worker('b', 'Popa Ana')],
    });
    mountPortal(signedIn(), '/angajati');

    const search = await screen.findByTestId('employees-search');
    await userEvent.type(search, 'stefan tar');
    expect(screen.getAllByTestId('employee-row').map((row) => row.textContent)).toEqual([
      'Țăran ȘtefanȘofer, Depozit',
    ]);

    await userEvent.clear(search);
    await userEvent.type(search, 'Zamfir');
    expect(screen.getByTestId('employees-no-match').textContent).toBe(
      'Niciun lucrător cu acest nume.'
    );
  });

  it('is one table on a desktop, which does not wait for the signatures', async () => {
    onDesktop();
    mockQuery(useListPortalClientEmployees, {
      items: [
        dan,
        worker('none', 'Lupu Ion', { tests: { ssm: testStatus(), su: testStatus() } }),
        worker('unverified', 'Moga Ion', {
          tests: { ssm: testStatus({ state: 'unverified' }), su: testStatus({ state: 'passed' }) },
        }),
        worker('worst', 'Stan Ion', {
          workplace: null,
          training: { ssm: due('2027-01-08'), su: overdue('2026-11-30') },
          tests: {
            ssm: testStatus({ state: 'annual_due', awaitingTest: 'annual' }),
            su: testStatus(),
          },
        }),
      ],
    });
    mockFailure(useListPortalClientSignatureRequests, 500);
    mountPortal(signedIn(), '/angajati');

    const table = await screen.findByTestId('employees-table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent)
    ).toEqual(['Nume', 'Post', 'Punct de lucru', 'SSM', 'SU', 'Teste']);
    const cells = within(table)
      .getAllByTestId('employee-row')
      .map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent)
      );
    const current = '12 martie 2027';
    expect(cells).toEqual([
      ['Stan Ion', 'Șofer', '', 'Scadentă 8 ianuarie 2027', 'Depășită', 'De susținut'],
      ['Ionescu Dan', 'Șofer', 'Depozit', current, current, 'La zi'],
      ['Lupu Ion', 'Șofer', 'Depozit', current, current, 'Fără test'],
      ['Moga Ion', 'Șofer', 'Depozit', current, current, ''],
    ]);
    expect(within(table).getByRole('link', { name: 'Ionescu Dan' }).getAttribute('href')).toBe(
      danPage
    );
    expect(screen.queryByTestId('signatures-unread')).toBeNull();
  });

  it.each(['/angajati', danPage, danRecordPage, '/angajati/semnaturi'])(
    'keeps an employee out of %s',
    async (path) => {
      mockQuery(useGetPortalMe, portalMe(participation()));
      const runtime = mountPortal(signedIn(), path);
      expect(await screen.findByTestId('portal-home')).toBeTruthy();
      expect(runtime.router.state.location.pathname).toBe('/');
    }
  );
});

describe('one worker', () => {
  it('shows where the training and the tests stand, the sheets and the trainings by year', async () => {
    mockQuery(useListPortalClientEmployees, {
      items: [
        {
          ...dan,
          training: {
            ssm: trainingStatus({ state: 'overdue', dueOn: '2026-11-30' }),
            su: trainingStatus(),
          },
          tests: {
            ssm: testStatus({ state: 'annual_due', awaitingTest: 'annual' }),
            su: testStatus({ state: 'passed', lastPassedOn: '2026-03-02' }),
          },
        },
      ],
    });
    mockQuery(
      useListPortalEmployeeTrainingRecords,
      trainingRecords({
        items: [periodic!, { ...introductory!, heldOn: '2025-02-03', source: 'paper' }],
      })
    );
    mountPortal(signedIn(), danPage);

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Ionescu Dan');
    expect(screen.getByText('Șofer, Depozit')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Înapoi la Lucrători' }).getAttribute('href')).toBe(
      '/angajati'
    );
    expect(screen.getByTestId('employee-training-ssm').textContent).toContain(
      'Termen: 30 noiembrie 2026'
    );
    expect(screen.getByTestId('training-state-ssm').dataset.tone).toBe('danger');
    expect(screen.getByTestId('employee-test-ssm').textContent).toBe('Test anual de susținut');
    expect(screen.getByTestId('employee-test-su').textContent).toBe(
      'Test promovat pe 2 martie 2026'
    );
    expect(screen.getByTestId('documents-sheet-ssm').textContent).toContain('1 instruire');

    const years = within(screen.getByTestId('employee-trainings')).getAllByRole('region');
    expect(years.map((year) => year.getAttribute('aria-label'))).toEqual(['2026', '2025']);
    const rows = screen.getAllByTestId('employee-training');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Instruire periodică SSM12 septembrie',
      'Instruire introductiv-generală SU3 februarie, de pe fișa pe hârtie',
    ]);
    expect(rows[0]!.getAttribute('href')).toBe(danRecordPage);
    expect(useListPortalEmployeeTrainingRecords).toHaveBeenCalledWith(
      participation().participantId,
      danId,
      expect.anything()
    );
  });

  it('says whose signature a training waits for, beyond the worker’s', async () => {
    mockQuery(useListPortalEmployeeTrainingRecords, waitingRecords);
    mountPortal(signedIn(), danPage);
    const [first] = await screen.findAllByTestId('employee-training');
    expect(first!.textContent).toBe(
      'Instruire periodică SSM12 septembrie, așteaptă semnătura: Ionescu Dan și Radu Stan (instructor)De semnat'
    );
  });

  it('shows a test sheet that waits, and lets only its signer open it', async () => {
    mockQuery(useListPortalClientSignatureRequests, { items: [testSheetSignature] });
    mountPortal(signedIn(), danPage);
    const [first] = await screen.findAllByTestId('employee-training');
    expect(first!.textContent).toBe(
      'Fișa de test la angajare SU21 octombrie, așteaptă semnătura: Ana Ionescu (examinator)De semnat'
    );
    expect(first!.getAttribute('href')).toBeNull();

    cleanup();
    mockQuery(useListPortalSignatureRequests, { items: [testSheetSignature] });
    mountPortal(signedIn(), danPage);
    const [own] = await screen.findAllByTestId('employee-training');
    expect(own!.textContent).toContain('așteaptă semnătura ta');
    expect(own!.getAttribute('href')).toBe('/semneaza?test=result-1');
  });

  it('names the others whose signature waits beside the reader’s own', async () => {
    mockQuery(useListPortalEmployeeTrainingRecords, waitingRecords);
    mockQuery(useListPortalClientSignatureRequests, { items: [signature(), trainerSignature] });
    mockQuery(useListPortalSignatureRequests, { items: [trainerSignature] });
    mountPortal(signedIn(), danPage);
    const [first] = await screen.findAllByTestId('employee-training');
    expect(first!.textContent).toContain(
      'așteaptă semnătura ta, așteaptă semnătura: Ionescu DanDe semnat'
    );
  });

  it('says why a sheet cannot be opened yet', async () => {
    mockQuery(useListPortalEmployeeTrainingRecords, trainingRecords({ items: [] }));
    mockQuery(
      useGetPortalEmployeeTrainingSheets,
      readySheets({ su: { ready: false, missing: ['employee.commute_route'] } })
    );
    mountPortal(signedIn(), danPage);
    expect((await screen.findByTestId('documents-sheet-ssm')).textContent).toBe(
      'Fișa SSMSe întocmește după prima instruire SSM.'
    );
    expect(screen.getByTestId('documents-sheet-su').textContent).toContain(
      'lipsește traseul de deplasare'
    );
    expect(screen.getByTestId('employee-trainings-empty').textContent).toBe(
      'Nicio instruire înregistrată încă.'
    );
  });

  it('gives each worker’s stored sheet its own link', async () => {
    const stored = { stored: true, sequences: [1] };
    mockQuery(useGetPortalEmployeeTrainingSheets, readySheets({ ssm: stored, su: stored }));
    vi.mocked(getPortalEmployeeTrainingSheetLink).mockImplementation(
      async (_participant, employeeId, domain, params) => ({
        url: `https://files.example.test/signed/${employeeId}-${domain}-${params?.sequence}`,
        fileName: `Fisa-${domain.toUpperCase()}.pdf`,
        expiresInSeconds: 600,
      })
    );
    const expectSheetOf = (employeeId: string) =>
      vi.waitFor(() => {
        const href = screen.getByTestId('documents-sheet-ssm').getAttribute('href');
        expect(new URL(href!).searchParams.get('source')).toBe(
          `https://files.example.test/signed/${employeeId}-ssm-1`
        );
      });
    const runtime = mountPortal(signedIn(), danPage);
    await expectSheetOf(danId);
    await runtime.router.navigate({ to: '/angajati/$employeeId', params: { employeeId: evaId } });
    await expectSheetOf(evaId);
  });

  it('retries only the part that could not be read', async () => {
    mockFailure(useListPortalEmployeeTrainingRecords, 500, trainingRecords());
    mountPortal(signedIn(), danPage);

    const trainings = await screen.findByTestId('employee-trainings');
    expect(within(trainings).queryByTestId('employee-training')).toBeNull();
    expect(screen.getByTestId('employee-standing').textContent).toContain('Următoarea');
    const refetch = vi.mocked(useListPortalEmployeeTrainingRecords).mock.results.at(-1)!.value
      .refetch;
    await userEvent.click(within(trainings).getByRole('button'));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('says a worker was not found', async () => {
    mockFailure(useListPortalEmployeeTrainingRecords, 404);
    mountPortal(signedIn(), danPage);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(
      'Lucrătorul nu a fost găsit'
    );
  });
});

describe("one worker's training", () => {
  beforeEach(() => mockQuery(useListPortalEmployeeTrainingRecords, waitingRecords));

  it('shows what was taught and who signed, with no button for the signatures of others', async () => {
    mockQuery(useListPortalClientSignatureRequests, { items: [signature(), trainerSignature] });
    mountPortal(signedIn(), danRecordPage);

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(
      'Instruire periodică SSM'
    );
    expect(screen.getByText('Ionescu Dan, 12 septembrie 2026')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Înapoi la lucrător' }).getAttribute('href')).toBe(
      danPage
    );
    expect(screen.getByTestId('training-record-material').textContent).toContain(
      periodic!.material
    );
    expect(
      screen.getAllByTestId('training-record-signature').map((row) => row.textContent)
    ).toEqual(['Ionescu DanNu a semnat încă', 'Radu StanInstructorNu a semnat încă']);
    expect(screen.queryByTestId('training-record-sign')).toBeNull();
  });

  it('leads the reader to sign what waits for them', async () => {
    mockQuery(useListPortalClientSignatureRequests, { items: [signature(), trainerSignature] });
    mockQuery(useListPortalSignatureRequests, { items: [trainerSignature] });
    mountPortal(signedIn(), danRecordPage);

    expect((await screen.findByTestId('training-record-sign')).getAttribute('href')).toBe(
      `/semneaza?instruire=${periodic!.id}`
    );
    expect(
      screen.getAllByTestId('training-record-signature').map((row) => row.textContent)
    ).toEqual(['Ionescu DanNu a semnat încă', 'Radu StanInstructorDe semnat']);
  });

  it.each([
    ['only this training', `/semneaza?instruire=${periodic!.id}`, ['false', 'true']],
    ['only this test sheet', '/semneaza?test=result-1', ['true', 'false']],
    ['nothing for a link that names nothing', '/semneaza?doar=act', ['false', 'false']],
  ])('ticks %s when it is opened to be signed', async (_, path, expected) => {
    mockQuery(useListPortalSignatureRequests, { items: [testSheetSignature, trainerSignature] });
    mountPortal(signedIn(), path);
    const boxes = await screen.findAllByRole('checkbox');
    const ticked = boxes.map((box) => box.getAttribute('aria-checked'));
    expect(ticked.slice(-2)).toEqual(expected);
  });

  it('still names a worker who left', async () => {
    mockQuery(useListPortalClientEmployees, { items: [] });
    mockQuery(useListPortalClientSignatureRequests, { items: [trainerSignature] });
    mountPortal(signedIn(), danRecordPage);
    expect(await screen.findByText('Ionescu Dan, 12 septembrie 2026')).toBeTruthy();
    cleanup();
    mountPortal(signedIn(), danPage);
    expect(await screen.findByRole('heading', { level: 1, name: 'Ionescu Dan' })).toBeTruthy();
  });

  it('says when it cannot tell whose signature waits', async () => {
    mockFailure(useListPortalSignatureRequests, 500);
    mountPortal(signedIn(), danRecordPage);
    expect(await screen.findByTestId('signatures-unread')).toBeTruthy();
    expect(screen.queryByTestId('training-record-sign')).toBeNull();
  });

  it('says a training was not found, with the way back to the worker', async () => {
    mountPortal(signedIn(), `${danPage}/instruiri/alta`);
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(
      'Instruirea nu a fost găsită'
    );
    expect(screen.getByRole('link', { name: 'Înapoi la lucrător' }).getAttribute('href')).toBe(
      danPage
    );
  });
});
