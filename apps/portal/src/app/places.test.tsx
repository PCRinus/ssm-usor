import '@/test/api-mock';

import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { record } from 'posthog-js/rrweb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getPortalEmployeeTrainingSheetLink,
  getPortalTrainingSheet,
  useGetPortalEmployeeData,
  useGetPortalEmployeeTrainingSheets,
  useGetPortalMe,
  useGetPortalSigningAgreementState,
  useGetPortalTrainingSheets,
  useListPortalClientEmployees,
  useListPortalEmployeeTrainingRecords,
  useListPortalResponsiblePersons,
  useListPortalTrainingRecords,
} from '@/api/generated/api';
import { portalReplay } from '@/app/observability/posthog';
import { chooseTheme } from '@/features/theme/theme';
import {
  disposeRuntimes,
  employeeData,
  fakeAuthClient,
  fakeSession,
  mockFailure,
  mockPending,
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

const agreementSignedOnPaper = {
  state: 'signed_on_paper' as const,
  generatedAt: '2026-10-01T08:00:00Z',
  signedAt: '2026-10-02T08:00:00Z',
  clientFileId: null,
  employeeSignedAt: null,
  employerSignedAt: null,
  awaiting: null,
  renewal: null,
  withdrawal: null,
};

beforeEach(() => {
  stubEmployeePortal();
  mockQuery(useGetPortalSigningAgreementState, {
    agreement: agreementSignedOnPaper,
    unavailable: null,
  });
});

afterEach(disposeRuntimes);

const signedIn = (user?: { email?: string; phone?: string }) => fakeAuthClient(fakeSession(user));

describe('Acasă', () => {
  it('greets the employee and shows their training per domain', async () => {
    mountPortal(signedIn(), '/');
    const home = await screen.findByTestId('portal-home');

    expect(within(home).getByRole('heading', { level: 1 }).textContent).toBe('Bună, Ana');
    expect(within(home).getByText('Tâmplar la Mobilă Bună S.A.')).toBeTruthy();
    const ssm = screen.getByTestId('home-training-ssm');
    expect(ssm.getAttribute('href')).toBe('/instruiri');
    expect(ssm.textContent).toContain('Următoarea: 12 martie 2027');
    expect(within(ssm).getByTestId('training-state-ssm').textContent).toBe('La zi');
    expect(within(ssm).getByTestId('training-state-ssm').dataset.tone).toBe('muted');
    expect(screen.getByTestId('home-training-su').textContent).toContain('Termen: ');
    expect(screen.getByTestId('training-state-su').textContent).toBe('Depășită');
    expect(screen.getByTestId('training-state-su').dataset.tone).toBe('danger');
  });

  it('says a domain without a training has none recorded yet', async () => {
    mockQuery(useGetPortalEmployeeData, {
      ...employeeData(),
      training: {
        ssm: trainingStatus(),
        su: trainingStatus({ state: 'untrained', dueOn: null }),
      },
    });
    mountPortal(signedIn(), '/');

    const su = await screen.findByTestId('home-training-su');
    expect(within(su).getByTestId('training-state-su').textContent).toBe('Neinstruit');
    expect(su.textContent).toContain('Instruirea la angajare nu e înregistrată încă.');
  });

  it('names the provider to ask, with a button that calls them', async () => {
    mountPortal(signedIn(), '/');
    const ask = await screen.findByTestId('ask-provider');
    expect(ask.textContent).toContain(employeeData().provider.name);
    expect(within(ask).getByRole('link', { name: 'Sună' }).getAttribute('href')).toBe(
      'tel:0722000111'
    );
  });

  it('offers no call to a provider without a phone', async () => {
    mockQuery(useGetPortalEmployeeData, {
      ...employeeData(),
      provider: { ...employeeData().provider, phone: null },
    });
    mountPortal(signedIn(), '/');
    expect(within(await screen.findByTestId('ask-provider')).queryByRole('link')).toBeNull();
  });

  it('keeps what there is to do in view when the employee data cannot be read', async () => {
    mockFailure(useGetPortalEmployeeData, 500);
    mountPortal(signedIn(), '/');

    expect(await screen.findByTestId('home-todo')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Pop Ana');
    expect(within(screen.getByTestId('home-training')).getByRole('button')).toBeTruthy();
    expect(screen.queryByTestId('ask-provider')).toBeNull();
  });

  it('counts a worker once, overdue before due, and opens the one worker it names', async () => {
    mockQuery(
      useGetPortalMe,
      portalMe(participation({ kind: 'client_administrator', employeeId: null }))
    );
    const employee = (id: string, ssm: string, su: string) => ({
      id,
      lastName: 'Pop',
      firstName: id,
      position: 'Tâmplar',
      workplace: null,
      training: {
        ssm: trainingStatus({ state: ssm as 'current' }),
        su: trainingStatus({ state: su as 'current' }),
      },
      tests: { ssm: testStatus(), su: testStatus() },
    });
    mockQuery(useListPortalClientEmployees, {
      items: [
        employee('a', 'current', 'current'),
        employee('b', 'due', 'current'),
        employee('c', 'due', 'overdue'),
        employee('d', 'overdue', 'overdue'),
      ],
    });
    mountPortal(signedIn(), '/');

    const all = await screen.findByTestId('home-workers-all');
    expect(all.getAttribute('href')).toBe('/angajati');
    expect(all.textContent).toContain('4 persoane');
    const due = screen.getByTestId('home-workers-due');
    expect(due.textContent).toContain('Un lucrător cu instruirea scadentă');
    expect(due.getAttribute('href')).toBe('/angajati/b');
    const overdue = screen.getByTestId('home-workers-overdue');
    expect(overdue.textContent).toContain('2 lucrători cu instruirea depășită');
    expect(overdue.textContent).toContain('Pop c');
    expect(overdue.getAttribute('href')).toBe('/angajati');
    expect(screen.queryByTestId('home-training')).toBeNull();
    expect(useGetPortalEmployeeData).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ query: { enabled: false } })
    );
  });

  it('shows an administrator who is also a worker their own training', async () => {
    mockQuery(useGetPortalMe, portalMe(participation({ kind: 'client_administrator' })));
    mockQuery(useListPortalClientEmployees, { items: [] });
    mountPortal(signedIn(), '/');

    expect(await screen.findByTestId('home-training')).toBeTruthy();
    expect(screen.getByText('Tâmplar și administrator în portal la Mobilă Bună S.A.')).toBeTruthy();
    expect(screen.getByTestId('home-workers')).toBeTruthy();
  });

  it("shows a client administrator the client's responsible persons with their roles", async () => {
    mockQuery(
      useGetPortalMe,
      portalMe(participation({ kind: 'client_administrator', employeeId: null }))
    );
    mockQuery(useListPortalResponsiblePersons, {
      items: [
        {
          id: '6f0c3e43-0c1b-4f4b-8a1e-0000000000b1',
          fullName: 'Radu Stan',
          jobTitle: 'Șef de atelier',
          roles: ['workplace_manager', 'fire_intervention_leader'],
          employeeId: '6f0c3e43-0c1b-4f4b-8a1e-0000000000e3',
          workplace: 'Atelierul din Lugoj',
        },
      ],
    });
    mountPortal(signedIn(), '/');

    const person = await screen.findByTestId('responsible-person');
    expect(person.textContent).toContain('Radu Stan');
    expect(person.textContent).toContain('Șef de atelier, Atelierul din Lugoj');
    expect(within(person).getByTestId('responsible-person-roles').textContent).toBe(
      'Conducător al locului de muncă, Șef echipă de primă intervenție'
    );
  });

  it('says when the client has designated nobody yet', async () => {
    mockQuery(
      useGetPortalMe,
      portalMe(participation({ kind: 'client_administrator', employeeId: null }))
    );
    mockQuery(useListPortalResponsiblePersons, { items: [] });
    mountPortal(signedIn(), '/');

    expect((await screen.findByTestId('responsible-persons-empty')).textContent).toBe(
      'Nicio persoană responsabilă desemnată încă.'
    );
  });

  it("does not show an employee the client's responsible persons", async () => {
    mountPortal(signedIn(), '/');
    expect(await screen.findByTestId('portal-home')).toBeTruthy();
    expect(screen.queryByTestId('responsible-persons')).toBeNull();
    expect(useListPortalResponsiblePersons).not.toHaveBeenCalled();
  });
});

describe('Instruiri', () => {
  it('lists the records newest first by year, with phase, material, trainer and duration', async () => {
    mockQuery(
      useListPortalTrainingRecords,
      trainingRecords({
        items: [
          ...trainingRecords().items,
          {
            ...trainingRecords().items[0]!,
            id: '6f0c3e43-0c1b-4f4b-8a1e-0000000000a3',
            phase: 'workplace',
            heldOn: '2025-07-01',
            durationMinutes: 61,
            admission: { admittedOn: '2025-07-01', name: 'Radu Stan', jobTitle: 'Șef' },
          },
        ],
      })
    );
    mountPortal(signedIn(), '/instruiri');

    const records = await screen.findAllByTestId('training-record');
    expect(records).toHaveLength(3);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Fișele tale',
      'Testele tale',
      '2026',
      '2025',
    ]);
    expect(records[0]!.textContent).toContain('12 sept. 2026');
    expect(records[0]!.textContent).toContain('Instruire periodică');
    expect(records[0]!.textContent).toContain(
      'Instructor Radu Stan, Șef de atelier. 1 oră și 30 de minute.'
    );
    expect(within(records[1]!).getByTestId('training-record-domain').textContent).toBe('SU');
    expect(records[1]!.textContent).toContain('8 ore.');
    expect(records[2]!.textContent).toContain('Instruire la locul de muncă, admis la lucru');
    expect(records[2]!.textContent).toContain('1 oră și 1 minut.');
  });

  it('says which slots are signed, electronically by the day in Romania or on paper', async () => {
    const [first, second] = trainingRecords().items;
    mockQuery(
      useListPortalTrainingRecords,
      trainingRecords({
        items: [
          {
            ...first!,
            verifier: { name: 'Maria Ionescu', jobTitle: 'Inspector SSM' },
            admission: { admittedOn: '2026-09-12', name: 'Radu Stan', jobTitle: 'Șef' },
            slots: [
              recordSlot('trainee', {
                state: 'signed',
                signedAt: '2026-10-17T22:30:00.000Z',
                signerName: 'Pop Ana',
              }),
              recordSlot('trainer', {
                state: 'signed',
                signedAt: '2026-10-18T07:00:00.000Z',
                signerName: 'Radu Stan',
                signerJobTitle: 'Șef de atelier',
              }),
              recordSlot('verifier', {
                state: 'paper',
                signedAt: '2026-10-16T09:00:00.000Z',
                signerName: 'Maria Ionescu',
                signerJobTitle: 'Inspector SSM',
              }),
              recordSlot('admitter', { state: 'void' }),
            ],
          },
          second!,
        ],
      })
    );
    mountPortal(signedIn(), '/instruiri');

    const records = await screen.findAllByTestId('training-record');
    expect(
      within(records[0]!)
        .getAllByTestId('training-record-signed')
        .map((line) => line.textContent)
    ).toEqual([
      'Semnat electronic pe 18 oct. 2026 (instruit, instructor).',
      'Semnat pe hârtie (verificator).',
    ]);
    expect(within(records[1]!).queryByTestId('training-record-signed')).toBeNull();
  });

  it('says in words what a training from the paper sheet does not write', async () => {
    const [first] = trainingRecords().items;
    mockQuery(
      useListPortalTrainingRecords,
      trainingRecords({
        items: [
          {
            ...first!,
            source: 'paper',
            slots: [],
            durationMinutes: null,
            material: null,
            trainer: { name: null, jobTitle: null },
          },
        ],
      })
    );
    mountPortal(signedIn(), '/instruiri');

    const [record] = await screen.findAllByTestId('training-record');
    expect(within(record!).getByTestId('training-material-text').textContent).toBe(
      'Material necompletat pe fișă'
    );
    expect(record!.textContent).toContain(
      'Instructor: nume neînscris pe fișă. Durata necompletată pe fișă.'
    );
  });

  it('says a training from the paper sheet was transcribed and signed there', async () => {
    const [first, second] = trainingRecords().items;
    mockQuery(
      useListPortalTrainingRecords,
      trainingRecords({ items: [{ ...first!, source: 'paper', slots: [] }, second!] })
    );
    mountPortal(signedIn(), '/instruiri');

    const records = await screen.findAllByTestId('training-record');
    expect(within(records[0]!).getByTestId('training-record-paper').textContent).toBe(
      'Transcrisă de pe fișă. Semnată pe hârtie.'
    );
    expect(within(records[0]!).queryByTestId('training-record-signed')).toBeNull();
    expect(within(records[1]!).queryByTestId('training-record-paper')).toBeNull();
  });

  it('counts the records of a ready sheet and says when it was last updated', async () => {
    mountPortal(signedIn(), '/instruiri');
    expect((await screen.findByTestId('training-sheet-ssm')).textContent).toContain(
      '1 instruire, actualizată 12\u00a0sept.\u00a02026'
    );
  });

  it('says a sheet without a training of its domain comes with the first one', async () => {
    mockQuery(
      useListPortalTrainingRecords,
      trainingRecords({ items: [trainingRecords().items[0]!] })
    );
    mountPortal(signedIn(), '/instruiri');

    expect((await screen.findByTestId('training-sheet-su-untrained')).textContent).toBe(
      'Se întocmește după prima instruire SU.'
    );
    expect(screen.queryByTestId('training-sheet-su-open')).toBeNull();
    expect(screen.getByTestId('training-sheet-ssm-open')).toBeTruthy();
  });

  it('says when no training is recorded yet', async () => {
    mockQuery(useListPortalTrainingRecords, trainingRecords({ items: [] }));
    mountPortal(signedIn(), '/instruiri');
    expect((await screen.findByTestId('training-records-empty')).textContent).toBe(
      'Nicio instruire înregistrată încă.'
    );
  });

  it('says what a sheet that is not ready lacks, for the specialist to fill', async () => {
    mockQuery(useGetPortalTrainingSheets, {
      ssm: {
        ready: false,
        missing: ['employee.commute_route', 'employee.workplace'],
        stored: false,
        sequences: [],
        versions: {},
      },
      su: {
        ready: false,
        missing: ['employee.workplace'],
        stored: false,
        sequences: [],
        versions: {},
      },
    });
    mountPortal(signedIn(), '/instruiri');

    expect((await screen.findByTestId('training-sheet-ssm-missing')).textContent).toBe(
      'Fișa nu poate fi întocmită încă: lipsesc traseul de deplasare și punctul de lucru; spune-i specialistului.'
    );
    expect(screen.getByTestId('training-sheet-su-missing').textContent).toBe(
      'Fișa nu poate fi întocmită încă: lipsește punctul de lucru; spune-i specialistului.'
    );
    expect(screen.queryByTestId('training-sheet-ssm-open')).toBeNull();
  });

  it('opens a ready sheet as a PDF in a tab opened before the request', async () => {
    const tab = {
      document: { write: vi.fn(), close: vi.fn(), title: '' },
      location: { replace: vi.fn() },
      close: vi.fn(),
    };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as never);
    URL.createObjectURL = vi.fn(() => 'blob:sheet');
    URL.revokeObjectURL = vi.fn();
    vi.mocked(getPortalTrainingSheet).mockResolvedValue(new Blob(['%PDF']));
    mountPortal(signedIn(), '/instruiri');

    await userEvent.click(await screen.findByTestId('training-sheet-su-open'));

    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(getPortalTrainingSheet).toHaveBeenCalledWith(
      participation().participantId,
      'su',
      undefined,
      expect.objectContaining({ baseUrl: 'http://localhost:8787' })
    );
    expect(tab.document.title).toBe('Fișa individuală SU');
    expect(tab.document.write).toHaveBeenCalledWith(
      expect.stringContaining('>Se pregătește fișa…</p>')
    );
    expect(tab.location.replace).toHaveBeenCalledWith('blob:sheet');
    open.mockRestore();
  });
});

describe('Datele mele', () => {
  const open = async (path: string) => {
    mountPortal(signedIn(), `/contul-meu/${path}`);
    const data = await screen.findByTestId('my-data');
    return (label: string) => within(data).queryByText(label)?.nextElementSibling?.textContent;
  };
  const note = () => screen.getByTestId('my-data-note').textContent;

  it('keeps the form labels readable in replay without employee or medical details', async () => {
    const events: unknown[] = [];
    for (const path of ['', '/la-locul-de-munca', '/date-personale', '/traseul-de-deplasare']) {
      const { dispose } = mountPortal(signedIn(), `/contul-meu${path}`);
      await screen.findByText(path ? 'Ai o întrebare?' : 'Ceva nu e corect?');
      record({ ...portalReplay, emit: (event) => events.push(event) })?.();
      dispose();
      cleanup();
    }

    const replay = JSON.stringify(events);
    expect(replay).toContain('Nume și prenume');
    expect(replay).toContain('Grupa sanguină');
    expect(replay).not.toMatch(
      /Pop Ana|M-17|Tâmplar|Atelierul din Lugoj|Timișoara|Rh pozitiv|strada Lungă|15 minute|0722|ana@/
    );
  });

  it('opens each part of the data from Contul meu, with what is inside or what is missing', async () => {
    mountPortal(signedIn(), '/contul-meu');

    for (const [row, title, inside] of [
      ['my-data-work', 'La locul de muncă', 'Tâmplar, Atelierul din Lugoj'],
      ['my-data-personal', 'Date personale', 'Lipsesc autorizațiile'],
      ['my-data-commute', 'Traseul de deplasare', '15 minute, pe jos'],
    ] as const) {
      const link = await screen.findByTestId(row);
      expect(link.textContent).toBe(`${title}${inside}`);
      await userEvent.click(link);
      expect(await screen.findByRole('heading', { level: 1, name: title })).toBeTruthy();
      const back = screen.getByRole('link', { name: 'Înapoi la Contul meu' });
      expect(back.getAttribute('aria-current')).toBeNull();
      await userEvent.click(back);
    }
  });

  it('names every field the page shows as not filled', async () => {
    const data = employeeData();
    Object.assign(data.employee, {
      workplace: null,
      birthDate: null,
      birthPlace: null,
      homeAddress: null,
      bloodGroup: null,
      rhFactor: null,
      education: null,
      commuteRoute: null,
      commuteMinutes: null,
    });
    mockQuery(useGetPortalEmployeeData, data);
    mountPortal(signedIn(), '/contul-meu');

    expect((await screen.findByTestId('my-data-work')).textContent).toContain(
      'Lipsește punctul de lucru'
    );
    expect(screen.getByTestId('my-data-personal').textContent).toContain(
      'Lipsesc data și locul nașterii, domiciliul, grupa sanguină și încă 2'
    );
    expect(screen.getByTestId('my-data-commute').textContent).toContain('Lipsesc ruta și durata');
  });

  it('says what the personal data holds when nothing is missing', async () => {
    const data = employeeData();
    data.employee.authorizations = 'Stivuitorist';
    mockQuery(useGetPortalEmployeeData, data);
    mountPortal(signedIn(), '/contul-meu');

    expect((await screen.findByTestId('my-data-personal')).textContent).toBe(
      'Date personaleDomiciliul, studiile și calificarea'
    );
  });

  it('calls the provider about a mistake, or only names them without a phone', async () => {
    const { dispose } = mountPortal(signedIn(), '/contul-meu');
    const correction = await screen.findByTestId('my-data-correction');
    expect(correction.getAttribute('href')).toBe('tel:0722000111');
    expect(correction.textContent).toContain('Sună la Prevenție Vest S.R.L., 0722 000 111');
    dispose();
    cleanup();

    const data = employeeData();
    data.provider.phone = null;
    mockQuery(useGetPortalEmployeeData, data);
    mountPortal(signedIn(), '/contul-meu');
    const named = await screen.findByTestId('my-data-correction');
    expect(named.tagName).not.toBe('A');
    expect(named.textContent).toContain('Spune-i specialistului SSM: Prevenție Vest S.R.L.');
  });

  it('shows the data about the work', async () => {
    const fact = await open('la-locul-de-munca');
    expect(fact('Nume și prenume')).toBe('Pop Ana');
    expect(fact('Marca')).toBe('M-17');
    expect(fact('Post de lucru')).toBe('Tâmplar');
    expect(fact('Funcția din contract')).toBe('Tâmplar universal');
    expect(fact('Punct de lucru')).toBe('Atelierul din Lugoj');
    expect(fact('Angajat din')).toBe('15 februarie 2024');
    expect(note()).toBe('Un câmp necompletat apare gol și pe fișă.');
  });

  it('does not say that a sheet leaves an unfilled workplace empty', async () => {
    const data = employeeData();
    data.employee.workplace = null;
    mockQuery(useGetPortalEmployeeData, data);
    const fact = await open('la-locul-de-munca');
    expect(fact('Punct de lucru')).toBe('Necompletat');
    expect(note()).toContain('în afară de punctul de lucru');
  });

  it('shows the personal data and who to ask about it', async () => {
    const fact = await open('date-personale');
    expect(fact('Data și locul nașterii')).toBe('4 mai 1990, Timișoara');
    expect(fact('Domiciliu')).toBe('Str. Lungă 5, Lugoj');
    expect(fact('Grupa sanguină')).toBe('A(II), Rh pozitiv');
    expect(fact('Studii')).toBe('Liceu');
    expect(fact('Calificare')).toBe('Tâmplar');
    expect(fact('Autorizații')).toBe('Necompletat');
    expect(fact('Adresa unde locuiești')).toBeUndefined();
    expect(note()).toBe('Un câmp necompletat apare gol și pe fișă.');
    expect(screen.getByRole('link', { name: 'Sună' }).getAttribute('href')).toBe('tel:0722000111');
  });

  it('shows where the worker lives when the specialist wrote an address apart from the domicile, and that no sheet prints it', async () => {
    const data = employeeData();
    data.employee.residenceAddress = 'Str. Florilor 9, Timișoara';
    mockQuery(useGetPortalEmployeeData, data);
    const fact = await open('date-personale');
    expect(fact('Adresa unde locuiești')).toBe('Str. Florilor 9, Timișoara');
    expect(note()).toContain('Adresa unde locuiești nu apare pe fișă.');
  });

  it('lists the means of transport by name, the one typed apart last', async () => {
    const data = employeeData();
    data.employee.commuteMeans = ['public_transport', 'on_foot'];
    data.employee.commuteMeansOther = 'Bacul de pe Mureș';
    mockQuery(useGetPortalEmployeeData, data);
    const fact = await open('traseul-de-deplasare');
    expect(fact('Ruta')).toBe('Pe jos, pe strada Lungă');
    expect(fact('Mijloace de transport')).toBe('Pe jos, Transport public, Bacul de pe Mureș');
    expect(fact('Durata')).toBe('15 minute');
    expect(screen.getByTestId('my-data-page').textContent).toContain('accident de muncă');
  });

  it('marks an empty commute as not filled, since the SSM sheet needs it', async () => {
    const data = employeeData();
    data.employee.commuteRoute = null;
    data.employee.commuteMeans = [];
    data.employee.commuteMinutes = 25;
    mockQuery(useGetPortalEmployeeData, data);
    const fact = await open('traseul-de-deplasare');
    expect(fact('Ruta')).toBe('Necompletat');
    expect(fact('Durata')).toBe('25 de minute');
    expect(fact('Mijloace de transport')).toBeUndefined();
    expect(note()).toContain('în afară de rută, pe care fișa SSM o cere');
  });

  it('sends an administrator without an employee row back to the account', async () => {
    mockQuery(
      useGetPortalMe,
      portalMe(participation({ kind: 'client_administrator', employeeId: null }))
    );
    const runtime = mountPortal(signedIn(), '/contul-meu/date-personale');
    expect(await screen.findByTestId('account-page')).toBeTruthy();
    expect(runtime.router.state.location.pathname).toBe('/contul-meu');
  });
});

describe('Contul meu', () => {
  const heading = () => screen.getByRole('heading', { level: 1 });

  it('names the worker, their position and number, the address signed in with and the firm', async () => {
    mountPortal(signedIn({ email: '', phone: '40721234567' }), '/contul-meu');

    expect((await screen.findByTestId('account-address')).textContent).toBe('+40 721 234 567');
    expect(heading().textContent).toBe('Pop Ana');
    expect(heading().nextElementSibling?.textContent).toBe('Tâmplar, marca M-17');
    expect(screen.getByTestId('account-client').textContent).toBe('Mobilă Bună S.A.');
    expect(screen.queryByTestId('account-switch')).toBeNull();
    expect(screen.getByTestId('account-privacy-notice').getAttribute('href')).toBe('/informare');
    expect(screen.getByTestId('sign-out')).toBeTruthy();
  });

  it('names the role of an administrator, with their own data only when they are a worker too', async () => {
    const administrator = { kind: 'client_administrator' as const };
    mockQuery(useGetPortalMe, portalMe(participation(administrator)));
    const { dispose } = mountPortal(signedIn(), '/contul-meu');
    expect(await screen.findByTestId('account-my-data')).toBeTruthy();
    expect(heading().nextElementSibling?.textContent).toBe('Administrator în portal');
    dispose();
    cleanup();

    mockQuery(useGetPortalMe, portalMe(participation({ ...administrator, employeeId: null })));
    mockPending(useGetPortalEmployeeData);
    mountPortal(signedIn(), '/contul-meu');
    expect(await screen.findByTestId('account-address')).toBeTruthy();
    expect(screen.queryByText('Datele mele')).toBeNull();
    expect(screen.queryByTestId('page-loading')).toBeNull();
  });

  it('keeps the settings and signing out when the data cannot be read', async () => {
    mockFailure(useGetPortalEmployeeData, 500, employeeData());
    mountPortal(signedIn(), '/contul-meu');

    expect(await screen.findByTestId('page-error')).toBeTruthy();
    expect(screen.queryByTestId('account-my-data')).toBeNull();
    expect(heading().textContent).toBe('Pop Ana');
    expect(heading().nextElementSibling?.textContent).toBe('Lucrător');
    expect(screen.getByTestId('account-address')).toBeTruthy();
    expect(screen.getByTestId('sign-out')).toBeTruthy();
  });

  it('offers to switch the firm when there are several', async () => {
    mockQuery(
      useGetPortalMe,
      portalMe(
        participation(),
        participation({ participantId: '6f0c3e43-0c1b-4f4b-8a1e-000000000002' })
      )
    );
    localStorage.setItem('ssm-usor.portal.participant.user-1', participation().participantId);
    mountPortal(signedIn(), '/contul-meu');

    expect((await screen.findByTestId('account-switch')).getAttribute('href')).toBe('/alege');
  });

  it('changes the appearance from its row, and leaves both rows to the header on a desktop', async () => {
    const { dispose } = mountPortal(signedIn(), '/contul-meu');
    const row = await screen.findByTestId('account-theme');
    expect(row.textContent).toBe('AspectulAutomat');
    await userEvent.click(within(row).getByRole('button', { name: 'Aspect: Automat' }));
    await userEvent.click(await screen.findByTestId('theme-dark'));
    expect(row.textContent).toBe('AspectulÎntunecat');
    act(() => chooseTheme('auto'));
    dispose();
    cleanup();

    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width >= 64rem)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    mountPortal(signedIn(), '/contul-meu');
    expect(await screen.findByTestId('account-address')).toBeTruthy();
    expect(screen.queryByTestId('account-theme')).toBeNull();
    expect(screen.queryByTestId('account-language')).toBeNull();
  });

  it('shows the privacy notice again, read-only', async () => {
    mountPortal(signedIn(), '/informare');
    expect((await screen.findByTestId('privacy-notice-text')).textContent).toContain(
      'Mobilă Bună S.A. este angajatorul tău'
    );
    expect(screen.queryByTestId('privacy-notice-accept')).toBeNull();
  });
});

describe('Lucrători', () => {
  beforeEach(() => {
    mockQuery(
      useGetPortalMe,
      portalMe(participation({ kind: 'client_administrator', employeeId: null }))
    );
    mockQuery(useListPortalClientEmployees, {
      items: [
        {
          id: '6f0c3e43-0c1b-4f4b-8a1e-0000000000e2',
          lastName: 'Ionescu',
          firstName: 'Dan',
          position: 'Șofer',
          workplace: 'Depozit',
          training: {
            ssm: trainingStatus({ state: 'due', dueOn: '2026-11-01' }),
            su: trainingStatus({ state: 'untrained', dueOn: null }),
          },
          tests: {
            ssm: testStatus({ state: 'pending', awaitingTest: 'hiring' }),
            su: testStatus(),
          },
        },
      ],
    });
  });

  it('lists the client employees with their two training states and their two test states', async () => {
    mountPortal(signedIn(), '/angajati');

    const row = await screen.findByTestId('employee-row');
    expect(row.textContent).toContain('Ionescu Dan');
    expect(row.textContent).toContain('Șofer, Depozit');
    expect(within(row).getByTestId('employee-state-ssm').textContent).toBe('Scadentă');
    expect(row.textContent).toContain('până la 1 noiembrie 2026');
    expect(within(row).getByTestId('employee-state-su').textContent).toBe('Neinstruit');
    expect(within(row).getByTestId('employee-test-state-ssm').textContent).toBe('De susținut');
    expect(within(row).getByTestId('employee-test-state-su').textContent).toBe('Fără test');
    expect(row.getAttribute('href')).toBe('/angajati/6f0c3e43-0c1b-4f4b-8a1e-0000000000e2');
  });

  it('finds an employee by name, without diacritics', async () => {
    mockQuery(useListPortalClientEmployees, {
      items: ['Ionescu Dan', 'Țăran Ștefan', 'Popa Ana'].map((name, index) => ({
        id: `6f0c3e43-0c1b-4f4b-8a1e-0000000000f${index}`,
        lastName: name.split(' ')[0]!,
        firstName: name.split(' ')[1]!,
        position: 'Șofer',
        workplace: null,
        training: { ssm: trainingStatus(), su: trainingStatus() },
        tests: { ssm: testStatus(), su: testStatus() },
      })),
    });
    mountPortal(signedIn(), '/angajati');

    await userEvent.type(await screen.findByTestId('employees-search'), 'stefan tar');
    const rows = screen.getAllByTestId('employee-row');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.textContent).toContain('Țăran Ștefan');

    await userEvent.clear(screen.getByTestId('employees-search'));
    await userEvent.type(screen.getByTestId('employees-search'), 'Zamfir');
    expect(screen.getByTestId('employees-no-match').textContent).toBe(
      'Niciun lucrător cu acest nume.'
    );
  });

  it("opens an employee's records and sheets", async () => {
    mockQuery(useListPortalEmployeeTrainingRecords, trainingRecords());
    mockQuery(useGetPortalEmployeeTrainingSheets, readySheets());
    mountPortal(signedIn(), '/angajati/6f0c3e43-0c1b-4f4b-8a1e-0000000000e2');

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Ionescu Dan');
    expect(screen.getAllByTestId('training-record')).toHaveLength(2);
    expect(screen.getByTestId('training-sheet-ssm-open')).toBeTruthy();
    expect(useListPortalEmployeeTrainingRecords).toHaveBeenCalledWith(
      participation().participantId,
      '6f0c3e43-0c1b-4f4b-8a1e-0000000000e2',
      expect.anything()
    );
  });

  it("gives each employee's stored sheet its own link", async () => {
    const stored = { ready: true, missing: [], stored: true, sequences: [1], versions: {} };
    mockQuery(useListPortalEmployeeTrainingRecords, trainingRecords());
    mockQuery(useGetPortalEmployeeTrainingSheets, { ssm: stored, su: stored });
    vi.mocked(getPortalEmployeeTrainingSheetLink).mockImplementation(
      async (_participant, employeeId, domain, params) =>
        Promise.resolve({
          url: `https://files.example.test/signed/${employeeId}-${domain}-${params?.sequence}`,
          fileName: `Fisa-${domain.toUpperCase()}.pdf`,
          expiresInSeconds: 600,
        })
    );
    const first = '6f0c3e43-0c1b-4f4b-8a1e-0000000000e2';
    const second = '6f0c3e43-0c1b-4f4b-8a1e-0000000000e3';
    const sourceOf = (link: HTMLElement) =>
      new URL(link.getAttribute('href')!).searchParams.get('source');
    const runtime = mountPortal(signedIn(), `/angajati/${first}`);

    await vi.waitFor(() =>
      expect(sourceOf(screen.getByTestId('training-sheet-ssm-open'))).toBe(
        `https://files.example.test/signed/${first}-ssm-1`
      )
    );

    await runtime.router.navigate({ to: '/angajati/$employeeId', params: { employeeId: second } });
    await vi.waitFor(() =>
      expect(sourceOf(screen.getByTestId('training-sheet-ssm-open'))).toBe(
        `https://files.example.test/signed/${second}-ssm-1`
      )
    );
  });

  it('keeps an employee out of the administrator pages', async () => {
    mockQuery(useGetPortalMe, portalMe(participation()));
    const runtime = mountPortal(signedIn(), '/angajati');
    expect(await screen.findByTestId('portal-home')).toBeTruthy();
    expect(runtime.router.state.location.pathname).toBe('/');
  });
});
