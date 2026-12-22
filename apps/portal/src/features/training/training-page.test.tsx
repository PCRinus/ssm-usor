import '@/test/api-mock';

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getPortalTestSheetLink,
  useGetPortalMe,
  useGetPortalSigningAgreementState,
  useGetPortalTests,
  useListPortalSignatureRequests,
  useListPortalTrainingRecords,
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
  portalTests,
  recordSlot,
  stubEmployeePortal,
  testResult,
  testStatus,
  trainingRecords,
} from '@/test/portal';

const signedIn = () => fakeAuthClient(fakeSession());
const [ssmRecord, suRecord] = trainingRecords().items as [
  ReturnType<typeof trainingRecords>['items'][number],
  ReturnType<typeof trainingRecords>['items'][number],
];
const waiting = { ...ssmRecord, slots: [recordSlot('trainee', { state: 'pending' })] };

const mockRecords = (...items: (typeof ssmRecord)[]) =>
  mockQuery(useListPortalTrainingRecords, trainingRecords({ items }));

beforeEach(() => {
  stubEmployeePortal();
  vi.mocked(getPortalTestSheetLink).mockResolvedValue({
    url: 'https://files.example.test/signed/test-sheet',
    fileName: 'Fisa-de-test.pdf',
    expiresInSeconds: 600,
  });
});

afterEach(disposeRuntimes);

const textsIn = (section: HTMLElement) =>
  within(section)
    .getAllByTestId('training-item')
    .map((row) => row.textContent);

describe('Instruiri', () => {
  it('puts what waits for the worker first and the rest by year, newest first', async () => {
    mockRecords(
      waiting,
      { ...suRecord, slots: [recordSlot('trainee', { state: 'signed' })] },
      {
        ...ssmRecord,
        id: 'paper',
        phase: 'workplace',
        heldOn: '2025-07-01',
        source: 'paper',
        slots: [],
      }
    );
    mockQuery(
      useGetPortalTests,
      portalTests({
        ssm: { status: testStatus({ state: 'pending', awaitingTest: 'hiring' }) },
        su: {
          results: [
            testResult({ id: 'annual', test: 'annual', takenOn: '2026-10-21', trainee: 'pending' }),
            testResult({ id: 'hiring', takenOn: '2025-12-11' }),
          ],
        },
      })
    );
    mountPortal(signedIn(), '/instruiri');

    expect(textsIn(await screen.findByTestId('training-todo'))).toEqual([
      'Testul la angajare SSMZece întrebăriDe susținut',
      'Fișa de test anual SU21 octombrie 2026De semnat',
      'Instruire periodică SSM12 septembrie 2026De semnat',
    ]);
    const years = screen.getAllByTestId('training-year');
    expect(years.map((year) => within(year).getByRole('heading').textContent)).toEqual([
      '2026',
      '2025',
    ]);
    expect(years.map(textsIn)).toEqual([
      ['Instruire introductiv-generală SU3 februarie'],
      [
        'Testul la angajare SU11 decembrie, promovat',
        'Instruire la locul de muncă SSM1 iulie, de pe fișa pe hârtie',
      ],
    ]);
  });

  it('opens the test, the training and the test sheet from their rows', async () => {
    mockRecords(ssmRecord);
    mockQuery(
      useGetPortalTests,
      portalTests({
        ssm: { status: testStatus({ state: 'pending', awaitingTest: 'hiring' }) },
        su: {
          results: [
            testResult({ id: 'waits', test: 'annual', takenOn: '2026-10-22', trainee: 'pending' }),
            testResult({ id: 'portal', test: 'annual', takenOn: '2026-10-21' }),
            testResult({ id: 'paper', takenOn: '2025-12-11', source: 'paper' }),
          ],
        },
      })
    );
    mountPortal(signedIn(), '/instruiri');

    await waitFor(() =>
      expect(screen.getAllByTestId('training-item').map((row) => row.getAttribute('href'))).toEqual(
        [
          '/instruiri/test/ssm/hiring',
          '/semneaza?test=waits',
          expect.stringContaining('/files/download?'),
          `/instruiri/${ssmRecord.id}`,
          '/instruiri/test/su/hiring',
        ]
      )
    );
  });

  it('says a started test continues where it stopped', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({
        ssm: {
          status: testStatus({ state: 'pending', awaitingTest: 'hiring' }),
          inProgress: {
            id: 'attempt',
            domain: 'ssm',
            test: 'hiring',
            startedAt: '2026-10-21T08:00:00Z',
            total: 10,
            questions: [],
          },
        },
      })
    );
    mountPortal(signedIn(), '/instruiri');
    expect((await screen.findByTestId('training-todo')).textContent).toContain(
      'continui de unde ai rămas'
    );
  });

  it('asks for nothing for a hiring test from paper that could not be verified', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({ ssm: { status: testStatus({ state: 'unverified' }) } })
    );
    mountPortal(signedIn(), '/instruiri');
    expect(await screen.findAllByTestId('training-year')).toHaveLength(1);
    expect(screen.queryByTestId('training-todo')).toBeNull();
  });

  it('says when no training is recorded yet', async () => {
    mockRecords();
    mountPortal(signedIn(), '/instruiri');
    expect((await screen.findByTestId('training-empty')).textContent).toBe(
      'Nicio instruire înregistrată încă.'
    );
  });

  it('does not show a partial list when the tests cannot be read', async () => {
    mockFailure(useGetPortalTests, 500);
    mountPortal(signedIn(), '/instruiri');
    expect(await screen.findByTestId('page-error')).toBeTruthy();
    expect(screen.queryByTestId('training-item')).toBeNull();
  });

  it('shows one table on a desktop, what waits on top, with a state only where it is known', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width >= 64rem)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    mockRecords(
      ssmRecord,
      { ...suRecord, slots: [recordSlot('trainee', { state: 'pending' })] },
      {
        ...ssmRecord,
        id: 'signed',
        heldOn: '2026-01-02',
        slots: [recordSlot('trainee', { state: 'signed' })],
      },
      { ...ssmRecord, id: 'paper', heldOn: '2025-07-01', source: 'paper', slots: [] }
    );
    mountPortal(signedIn(), '/instruiri');

    const table = await screen.findByTestId('training-table');
    const rows = within(table)
      .getAllByTestId('training-item')
      .map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent));
    expect(rows).toEqual([
      ['3 februarie 2026', 'Instruire introductiv-generală', 'SU', 'Ioana Dinu', 'De semnat'],
      ['12 septembrie 2026', 'Instruire periodică', 'SSM', 'Radu Stan', ''],
      ['2 ianuarie 2026', 'Instruire periodică', 'SSM', 'Radu Stan', 'Semnată'],
      ['1 iulie 2025', 'Instruire periodică', 'SSM', 'Radu Stan', 'Pe hârtie'],
    ]);
    expect(screen.queryByTestId('training-year')).toBeNull();
    expect(within(table).getAllByRole('link')[0]!.getAttribute('aria-label')).toBe(
      'Instruire introductiv-generală, SU, 3 februarie 2026'
    );
  });
});

describe('one training', () => {
  const open = (record: typeof ssmRecord) => {
    mockRecords(record);
    mountPortal(signedIn(), `/instruiri/${record.id}`);
    return screen.findByTestId('training-record-page');
  };
  const signatures = () =>
    screen.getAllByTestId('training-record-signature').map((row) => row.textContent);

  it('says what was taught, by whom, for how long, and who admitted the worker', async () => {
    const page = await open({
      ...ssmRecord,
      durationMinutes: 61,
      phase: 'supplementary',
      supplementaryReason: 'after_accident',
      verifier: { name: 'Maria Ionescu', jobTitle: 'Inspector SSM' },
      admission: { admittedOn: '2026-09-13', name: 'Radu Stan', jobTitle: 'Șef' },
    });
    expect(within(page).getByRole('heading', { level: 1 }).textContent).toBe(
      'Instruire periodică suplimentară SSM'
    );
    expect(page.textContent).toContain('12 septembrie 2026');
    expect(within(page).getByTestId('training-record-material').textContent).toContain(
      'Instrucțiuni proprii pentru utilizarea fierăstrăului circular.'
    );
    const facts = within(page).getByTestId('training-record-facts');
    expect([...facts.children].map((fact) => fact.textContent)).toEqual([
      'InstructorRadu Stan, Șef de atelier',
      'VerificatorMaria Ionescu, Inspector SSM',
      'Durata1 oră și 1 minut',
      'MotivulReluarea activității după un accident de muncă',
      'OcupațiaTâmplar',
      'Admis la lucru13 septembrie 2026, Radu Stan, Șef',
    ]);
    expect(within(page).queryByTestId('training-record-signatures')).toBeNull();
    expect(within(page).queryByTestId('training-record-sign')).toBeNull();
  });

  it('says who signed, by the day in Romania or on paper, and who has not', async () => {
    await open({
      ...ssmRecord,
      verifier: { name: 'Maria Ionescu', jobTitle: 'Inspector SSM' },
      slots: [
        recordSlot('trainee', { state: 'signed', signedAt: '2026-10-17T22:30:00.000Z' }),
        recordSlot('trainer', { state: 'pending' }),
        recordSlot('verifier', { state: 'paper', signerName: 'Maria Ionescu' }),
        recordSlot('admitter', { state: 'void' }),
      ],
    });
    expect(signatures()).toEqual([
      'TuSemnat electronic pe 18 octombrie 2026',
      'Radu StanInstructorNu a semnat încă',
      'Maria IonescuVerificator, semnat pe hârtie',
    ]);
    expect(screen.queryByTestId('training-record-sign')).toBeNull();
  });

  it('says in words what a training from the paper sheet does not write', async () => {
    const page = await open({
      ...ssmRecord,
      source: 'paper',
      slots: [],
      durationMinutes: null,
      material: null,
      trainer: { name: null, jobTitle: null },
    });
    expect(page.textContent).toContain('Material necompletat pe fișă');
    expect(page.textContent).toContain('Instructornume neînscris pe fișă');
    expect(page.textContent).toContain('DurataNecompletată pe fișă');
    expect(within(page).getByTestId('training-record-signatures').textContent).toContain(
      'Transcrisă de pe fișă. Semnată pe hârtie.'
    );
  });

  const request = (id: string, record: typeof ssmRecord, agreement: 'signed' | null = null) => ({
    id,
    kind: 'training_record' as const,
    label: '',
    slot: 'trainee' as const,
    issuedAt: '2026-10-17T08:00:00Z',
    signerName: 'Pop Ana',
    employee: { id: participation().employeeId!, lastName: 'Pop', firstName: 'Ana' },
    record: {
      ...record,
      durationMinutes: 90,
      material: 'Instrucțiuni proprii',
      trainer: { name: 'Radu Stan', jobTitle: 'Șef de atelier' },
      employee: { id: participation().employeeId!, lastName: 'Pop', firstName: 'Ana' },
    },
    testSheet: null,
    agreement: agreement && {
      state: 'signed_electronically' as const,
      employeeSignedAt: '2026-10-17T09:00:00Z',
      employerSignedAt: '2026-10-18T09:00:00Z',
    },
  });

  const choices = async () =>
    (await screen.findAllByRole('checkbox')).map((check) => check.getAttribute('aria-checked'));

  it('opens the signing page with only this training chosen', async () => {
    mockQuery(useListPortalSignatureRequests, {
      items: [request('other', suRecord), request('this', waiting)],
    });
    mockQuery(useGetPortalSigningAgreementState, { agreement: null, unavailable: null });
    await open(waiting);
    expect(signatures()).toEqual(['TuDe semnat']);
    await userEvent.click(screen.getByTestId('training-record-sign'));

    expect(await choices()).toEqual(['false', 'false', 'true']);
    expect(screen.getByTestId('signing-agreement-warning')).toBeTruthy();
  });

  it.each(['', '7', 'nimic'])('chooses nothing for the training "%s"', async (id) => {
    mockQuery(useListPortalSignatureRequests, { items: [request('this', waiting)] });
    mockQuery(useGetPortalSigningAgreementState, { agreement: null, unavailable: null });
    mountPortal(signedIn(), `/semneaza?instruire=${id}`);
    expect(await choices()).toEqual(['false', 'false']);
  });

  it('does not call the agreement unsigned while only its newer text waits', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [request('this', waiting, 'signed')] });
    mockQuery(useGetPortalSigningAgreementState, { agreement: null, unavailable: null });
    mountPortal(signedIn(), `/semneaza?instruire=${waiting.id}`);
    expect(await choices()).toEqual(['false', 'true']);
    expect(screen.queryByTestId('signing-agreement-warning')).toBeNull();
  });

  it('says calmly that a training is not found, with the way back', async () => {
    mountPortal(signedIn(), '/instruiri/6f0c3e43-0c1b-4f4b-8a1e-0000000000ff');
    const page = await screen.findByTestId('training-record-page');
    expect(within(page).getByRole('heading', { level: 1 }).textContent).toBe(
      'Instruirea nu a fost găsită'
    );
    expect(
      within(page).getByRole('link', { name: 'Înapoi la Instruiri' }).getAttribute('href')
    ).toBe('/instruiri');
  });

  it('sends home an administrator who is not a worker', async () => {
    mockQuery(
      useGetPortalMe,
      portalMe(participation({ kind: 'client_administrator', employeeId: null }))
    );
    mountPortal(signedIn(), `/instruiri/${ssmRecord.id}`);
    expect(await screen.findByTestId('portal-home')).toBeTruthy();
  });
});
