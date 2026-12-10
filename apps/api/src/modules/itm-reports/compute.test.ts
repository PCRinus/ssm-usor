import { type ItmReportOverrides, itmReportSchema } from '@ssm-usor/contracts';
import { fiamCodeLists, fiamOptionKey } from '@ssm-usor/contracts/fiam-codes';
import { describe, expect, it } from 'vitest';

import {
  clientInclusion,
  computeItmReport,
  eventPlace,
  type ItmReportSources,
  type ReportAccidentCase,
  type ReportClient,
  type StoredItmReport,
  toItmReportDocument,
} from './compute';

const semester = { year: 2026, half: 2 } as const;
// The semester in Romanian time: 1 July 00:00 is 30 June 21:00 UTC, 1 January 00:00 is 31
// December 22:00 UTC.
const inSemester = '2026-09-15T08:00:00Z';
const beforeSemester = '2026-06-30T20:59:00Z';
const firstMoment = '2026-06-30T21:00:00Z';
const lastMoment = '2026-12-31T21:59:00Z';
const afterSemester = '2026-12-31T22:00:00Z';

const ids = {
  alfa: '00000000-0000-4000-8000-00000000000a',
  beta: '00000000-0000-4000-8000-00000000000b',
  gama: '00000000-0000-4000-8000-00000000000c',
};
const members = {
  maria: { userId: 'aaaaaaaa-0000-4000-8000-000000000001', fullName: 'Maria Popescu' },
  ion: { userId: 'aaaaaaaa-0000-4000-8000-000000000002', fullName: 'Ion Ionescu' },
  dan: { userId: 'aaaaaaaa-0000-4000-8000-000000000003', fullName: 'Dan Stan' },
};

const client = (overrides: Partial<ReportClient> = {}): ReportClient => ({
  id: ids.alfa,
  legalName: 'S.C. Alfa Construct S.R.L.',
  caenCode: '0119',
  archivedAt: null,
  contract: { startDate: '2025-03-01', durationMonths: 12, renewsAutomatically: true },
  firstWorkOn: null,
  office: { addressLine: 'Str. Exemplului nr. 3', locality: 'Reșița', countyCode: 'CS' },
  ...overrides,
});

const sources = (overrides: Partial<ItmReportSources> = {}): ItmReportSources => ({
  semester,
  organization: {
    name: 'Safety',
    legal_name: 'S.C. Safety S.R.L.',
    county_code: 'TM',
    locality: 'Timișoara',
    address_line: 'Str. Lungă 5',
    postal_code: '300001',
    phone: '0722 776 011',
    email: 'office@safety.example',
    cui: '1590082',
    trade_register_number: 'J35/535/2022',
    trade_register_date: '2022-03-01',
    authorization_certificate_number: '17664',
    authorization_certificate_date: '2022-09-30',
    legal_representative_name: 'Maria Popescu',
    legal_representative_role: 'Administrator',
    head_of_service_name: 'Ion Ionescu',
  },
  members: Object.values(members),
  clients: [client()],
  employees: [],
  trainings: [],
  testResults: [],
  issues: [],
  dutiesAcknowledgedAt: [],
  accidentStepsDone: [],
  accidentCases: [],
  ...overrides,
});

const stored = (overrides: Partial<StoredItmReport> = {}): StoredItmReport => ({
  format: null,
  reportNumber: null,
  reportDate: null,
  overrides: { cells: {}, rows: {} },
  ...overrides,
});

const rowOf = (report: ReturnType<typeof computeItmReport>, clientId = ids.alfa) =>
  report.rows.find((row) => row.clientId === clientId)!;

describe('which clients', () => {
  const ended = { startDate: '2025-07-01', durationMonths: 12, renewsAutomatically: false };
  const later = { startDate: '2027-01-01', durationMonths: 12, renewsAutomatically: true };

  it.each([
    ['renewing contract', {}, true, true, 'contract din 01.03.2025'],
    ['ended non-renewing', { contract: ended }, true, false, 'contract 01.07.2025 – 30.06.2026'],
    [
      'ending on first day',
      { contract: { ...ended, startDate: '2025-07-02' } },
      true,
      true,
      'contract 02.07.2025 – 01.07.2026',
    ],
    ['starting after semester', { contract: later }, true, false, 'contract din 01.01.2027'],
    [
      'starting on last day',
      { contract: { ...later, startDate: '2026-12-31' } },
      true,
      true,
      'contract din 31.12.2026',
    ],
    [
      'archived in semester',
      { archivedAt: '2026-09-10T10:00:00Z' },
      true,
      true,
      'contract din 01.03.2025, arhivat la 10.09.2026',
    ],
    [
      'archived at start',
      { archivedAt: firstMoment },
      true,
      true,
      'contract din 01.03.2025, arhivat la 01.07.2026',
    ],
    ['archived before', { archivedAt: beforeSemester }, false, false, 'arhivat la 30.06.2026'],
    [
      'no contract, earlier work',
      { contract: null, firstWorkOn: '2025-11-01' },
      true,
      true,
      'fără contract, activitate din 01.11.2025',
    ],
    [
      'no contract, last day work',
      { contract: null, firstWorkOn: '2026-12-31' },
      true,
      true,
      'fără contract, activitate din 31.12.2026',
    ],
    [
      'no contract or work',
      { contract: null },
      true,
      false,
      'fără contract, nicio activitate înregistrată',
    ],
  ] as const)('decides inclusion: %s', (_, overrides, listed, included, source) => {
    expect(clientInclusion(client(overrides), semester)).toEqual({ listed, included, source });
  });

  it('takes the owner’s inclusion over the app’s', () => {
    const report = computeItmReport(
      sources({
        clients: [
          client(),
          client({ id: ids.beta, legalName: 'Beta SRL', contract: null }),
          client({ id: ids.gama, legalName: 'Gama SA', archivedAt: beforeSemester }),
        ],
      }),
      stored({
        overrides: { cells: {}, rows: { [ids.alfa]: false, [ids.beta]: true, [ids.gama]: true } },
      })
    );
    expect(
      report.rows.map(({ clientId, included, includedComputed }) => ({
        clientId,
        included,
        includedComputed,
      }))
    ).toEqual([
      { clientId: ids.alfa, included: false, includedComputed: true },
      { clientId: ids.beta, included: true, includedComputed: false },
    ]);
  });

  it('leaves a client archived before the semester out of the rows', () => {
    const report = computeItmReport(
      sources({ clients: [client({ archivedAt: beforeSemester })] }),
      null
    );
    expect(report.rows).toEqual([]);
  });

  it('orders the rows by the printed beneficiary', () => {
    const report = computeItmReport(
      sources({
        clients: [
          client({ id: ids.alfa, legalName: 'Ștefan Trans SRL' }),
          client({ id: ids.beta, legalName: 'S.C. Zeta S.A.' }),
          client({ id: ids.gama, legalName: 'SRL Beta' }),
        ],
      }),
      null
    );
    expect(report.rows.map((row) => row.cells.beneficiary.value)).toEqual([
      'Beta SRL',
      'Ștefan Trans SRL',
      'Zeta S.A.',
    ]);
  });
});

describe('columns', () => {
  it('writes the beneficiary without "S.C." and with its form last, and the CAEN code as text', () => {
    const row = rowOf(computeItmReport(sources(), null));
    expect(row.cells.beneficiary).toEqual({
      value: 'Alfa Construct S.R.L.',
      computed: 'Alfa Construct S.R.L.',
      source: 'denumirea clientului',
      overridden: false,
    });
    expect(row.cells.caen.value).toBe('0119');
  });

  it('adds the registered office to the beneficiary in Caraș-Severin’s format', () => {
    const beneficiary = (office: ReportClient['office']) =>
      rowOf(
        computeItmReport(
          sources({ clients: [client({ office })] }),
          stored({ format: 'caras_severin' })
        )
      ).cells.beneficiary;
    expect(beneficiary(client().office)).toMatchObject({
      value: 'Alfa Construct S.R.L.; Reșița, Str. Exemplului nr. 3, jud. Caraș-Severin',
      source: 'denumirea și sediul clientului',
    });
    expect(beneficiary({ addressLine: null, locality: null, countyCode: null }).value).toBe(
      'Alfa Construct S.R.L.'
    );
  });

  it('counts the employees on the semester’s last day, archived rows aside', () => {
    const employee = (
      id: string,
      hired_at: string,
      terminated_at: string | null,
      archived_at: string | null = null,
      client_id = ids.alfa
    ) => ({ id, client_id, hired_at, terminated_at, archived_at });
    const report = computeItmReport(
      sources({
        employees: [
          employee('e1', '2020-01-01', null),
          employee('e2', '2026-12-31', null),
          employee('e3', '2026-03-01', '2027-01-02'),
          employee('e4', '2026-03-01', '2026-12-31'),
          employee('e5', '2027-01-01', null),
          employee('e6', '2020-01-01', null, '2026-10-01T10:00:00Z'),
          employee('e7', '2020-01-01', null, null, ids.beta),
        ],
      }),
      null
    );
    expect(rowOf(report).cells.employees).toMatchObject({
      value: 3,
      source: 'lucrători la 31 decembrie',
    });
  });

  it('counts the distinct employees trained or tested in occupational safety in the semester', () => {
    const report = computeItmReport(
      sources({
        employees: [
          {
            id: 'e9',
            client_id: ids.alfa,
            hired_at: '2020-01-01',
            terminated_at: null,
            archived_at: '2026-08-01T00:00:00Z',
          },
        ],
        trainings: [
          training({ attendeeIds: ['e1', 'e2', 'e9'] }),
          training({ attendeeIds: ['e2', 'e3'] }),
          training({ heldOn: '2026-06-30', attendeeIds: ['e4'] }),
        ],
        testResults: [
          { client_id: ids.alfa, employee_id: 'e3', taken_on: '2026-07-01' },
          { client_id: ids.alfa, employee_id: 'e5', taken_on: '2026-12-31' },
          { client_id: ids.alfa, employee_id: 'e6', taken_on: '2027-01-01' },
        ],
      }),
      null
    );
    expect(rowOf(report).cells.participants.value).toBe(4);
  });

  describe('col. 1', () => {
    it('lists the points of art. 15 (1) seen done in the semester, as the format writes them', () => {
      const input = sources({
        issues: [
          issue('risk_assessment'),
          issue('training_themes'),
          issue('signing_regulation_annex'),
          issue('cover_decisions'),
          issue('prevention_plan', { issuedAt: beforeSemester }),
          issue('prevention_plan', { issuedAt: afterSemester }),
          issue('accident_communication', { workAccidentCaseId: 'case-1' }),
          issue('work_accident_fiam', { workAccidentCaseId: 'case-1' }),
        ],
        trainings: [training()],
        testResults: [{ client_id: ids.alfa, employee_id: 'e1', taken_on: '2026-08-01' }],
        dutiesAcknowledgedAt: [{ client_id: ids.alfa, signed_at: lastMoment }],
        accidentStepsDone: [{ client_id: ids.alfa, completed_at: inSemester }],
      });
      expect(rowOf(computeItmReport(input, null)).cells.activities).toEqual({
        value: 'Art. 15 alin. (1) pct. 1, 5, 7, 8, 22, 23 din H.G. 1425/2006',
        computed: 'Art. 15 alin. (1) pct. 1, 5, 7, 8, 22, 23 din H.G. 1425/2006',
        source:
          '4 documente emise, 1 instruire, 1 test, 1 fișă de atribuții semnată, 1 etapă de accident încheiată',
        overridden: false,
      });
      expect(
        rowOf(computeItmReport(input, stored({ format: 'bihor' }))).cells.activities.value
      ).toBe('1;5;7;8;22;23');
    });

    it('leaves the cell empty when nothing was seen', () => {
      expect(rowOf(computeItmReport(sources(), null)).cells.activities).toMatchObject({
        value: null,
        source: 'nicio activitate înregistrată în semestru',
      });
    });
  });

  describe('events', () => {
    const accident = (
      work_accident_victims: ReportAccidentCase['work_accident_victims'] = [],
      overrides: Partial<ReportAccidentCase> = {}
    ): ReportAccidentCase => ({
      id: 'case',
      client_id: ids.alfa,
      occurred_at: inSemester,
      kind: 'accident',
      ending: 'none',
      work_accident_victims,
      ...overrides,
    });
    const victim = (
      consequence: ReportAccidentCase['work_accident_victims'][number]['consequence'],
      registering_employer_name: string | null = null,
      fiam_answers: ReportAccidentCase['work_accident_victims'][number]['fiam_answers'] = {}
    ) => ({ consequence, registering_employer_name, fiam_answers });

    it.each([
      [
        'temporary incapacity',
        [victim('minor'), victim('temporary_incapacity')],
        {},
        'workAccidents',
      ],
      ['death', [victim('death')], {}, 'workAccidents'],
      ['invalidity', [victim('confirmed_invalidity')], {}, 'workAccidents'],
      ['every consequence minor', [victim('minor'), victim('minor')], {}, 'minorAccidents'],
      ['minor and not yet known', [victim('minor'), victim('unknown')], {}, 'minorAccidents'],
      ['no consequence known yet', [victim('unknown')], {}, 'unknownConsequence'],
      ['no victim recorded', [], {}, 'noVictim'],
      ['only victims of another employer', [victim('death', 'Beta SRL')], {}, null],
      [
        'another employer’s victim worse than ours',
        [victim('death', 'Beta SRL'), victim('minor')],
        {},
        'minorAccidents',
      ],
      ['commuting case', [victim('unknown')], { kind: 'commute' }, 'commuteAccidents'],
      ['road case', [victim('death')], { kind: 'road' }, 'commuteAccidents'],
      ['dangerous incident', [], { kind: 'dangerous_incident' }, 'dangerousIncidents'],
      ['disappearance', [victim('unknown')], { kind: 'missing_person' }, 'missingPerson'],
      ['not a work accident', [victim('death')], { ending: 'not_work_accident' }, null],
      [
        'not a work accident incident',
        [],
        { ending: 'not_work_accident', kind: 'dangerous_incident' },
        null,
      ],
      ['archived declaration', [victim('death')], { ending: 'declaration_archived' }, null],
      [
        'archived declaration incident',
        [],
        { ending: 'declaration_archived', kind: 'dangerous_incident' },
        null,
      ],
      ['registered minor accident', [victim('minor')], { ending: 'registered' }, 'minorAccidents'],
    ] as const)('places %s', (_, victims, overrides, place) => {
      expect(eventPlace(accident([...victims], overrides))).toBe(place);
    });

    const [workerCause, otherWorkerCause] = fiamCodeLists.workerCauses;
    const [equipmentCause] = fiamCodeLists.equipmentCauses;
    const fiam = {
      workerCauses: [fiamOptionKey(workerCause!), fiamOptionKey(otherWorkerCause!)],
      equipmentCauses: [fiamOptionKey(equipmentCause!)],
    };
    const cases = [
      accident([victim('temporary_incapacity', null, fiam)], { id: 'a' }),
      accident([victim('minor', null, { workerCauses: fiam.workerCauses.slice(0, 1) })], {
        id: 'b',
      }),
      accident([victim('minor')], { id: 'c', kind: 'commute' }),
      accident([], { id: 'd', kind: 'dangerous_incident' }),
      accident([victim('unknown')], { id: 'e' }),
      accident([], { id: 'f' }),
      accident([victim('unknown')], { id: 'g', kind: 'missing_person' }),
      accident([victim('death', 'Beta SRL')], { id: 'h' }),
      accident([victim('death')], { id: 'i', occurred_at: beforeSemester }),
      accident([victim('death')], { id: 'j', client_id: ids.beta }),
    ];

    it('counts the cases of the semester in their columns, Da as the sum, Nu as 0', () => {
      const { cells } = rowOf(computeItmReport(sources({ accidentCases: cases }), null));
      const counts = Object.fromEntries(
        (
          [
            'eventsYes',
            'eventsNo',
            'minorAccidents',
            'workAccidents',
            'commuteAccidents',
            'dangerousIncidents',
            'occupationalDiseases',
          ] as const
        ).map((key) => [key, cells[key].value])
      );
      expect(counts).toEqual({
        eventsYes: 4,
        eventsNo: 0,
        minorAccidents: 1,
        workAccidents: 1,
        commuteAccidents: 1,
        dangerousIncidents: 1,
        occupationalDiseases: null,
      });
      expect(cells.workAccidents.source).toBe('1 dosar în semestru');
      expect(cells.occupationalDiseases.source).toBeNull();
      expect(cells.remarks).toEqual({
        value:
          '1 eveniment fără victimă înregistrată; 1 accident cu urmări încă necunoscute; 1 persoană dispărută',
        computed:
          '1 eveniment fără victimă înregistrată; 1 accident cu urmări încă necunoscute; 1 persoană dispărută',
        source: 'din dosarele de accident',
        overridden: false,
      });
    });

    it('writes the causes chosen in the FIAMs', () => {
      const input = sources({ accidentCases: cases });
      expect(rowOf(computeItmReport(input, null)).cells.cause).toMatchObject({
        value: [workerCause!.label, otherWorkerCause!.label, equipmentCause!.label].join('; '),
        source: 'cauzele alese în FIAM',
      });
    });

    it('writes the causes’ codes with their list letters in Caraș-Severin’s format', () => {
      const input = sources({ accidentCases: cases });
      expect(
        rowOf(computeItmReport(input, stored({ format: 'caras_severin' }))).cells.cause
      ).toMatchObject({
        value: [
          `a.${workerCause!.code}`,
          `a.${otherWorkerCause!.code}`,
          `b.${equipmentCause!.code}`,
        ].join('; '),
        source: 'cauzele alese în FIAM',
      });
    });

    it('leaves the cause to type in Bihor’s format when a client had several events', () => {
      const bihor = (accidentCases: ReportAccidentCase[]) =>
        rowOf(computeItmReport(sources({ accidentCases }), stored({ format: 'bihor' }))).cells
          .cause;
      expect(bihor(cases)).toMatchObject({
        value: null,
        source: '4 evenimente: ITM-ul cere aici procesele-verbale de cercetare',
      });
      expect(bihor(cases.slice(1, 2))).toMatchObject({
        value: workerCause!.label,
        source: 'cauzele alese în FIAM',
      });
    });

    it('adds the typed occupational diseases to Da, unless Da itself is overridden', () => {
      const input = sources({ accidentCases: cases });
      const typed = (cells: ItmReportOverrides['cells'][string]) =>
        rowOf(
          computeItmReport(input, stored({ overrides: { rows: {}, cells: { [ids.alfa]: cells } } }))
        ).cells.eventsYes;
      expect(typed({ occupationalDiseases: 2 })).toMatchObject({ value: 6, computed: 6 });
      expect(typed({ occupationalDiseases: 2, workAccidents: 0 })).toMatchObject({ value: 5 });
      expect(typed({ occupationalDiseases: 2, eventsYes: 1 })).toMatchObject({
        value: 1,
        computed: 6,
        overridden: true,
      });
    });
  });

  it('names the members who trained, by signature or by name, and who issued', () => {
    const report = computeItmReport(
      sources({
        trainings: [
          training({ trainerAccountIds: [members.ion.userId] }),
          training({ trainerName: 'POPESCU Maria' }),
          training({ trainerName: 'Gheorghe Vasile' }),
          training({ heldOn: '2026-01-10', trainerName: 'Dan Stan' }),
        ],
        issues: [
          issue('risk_assessment', { issuedBy: members.maria.userId }),
          issue('risk_assessment', { issuedBy: 'bbbbbbbb-0000-4000-8000-00000000000f' }),
        ],
      }),
      null
    );
    expect(rowOf(report).cells.people).toMatchObject({
      value: 'Ion Ionescu, Maria Popescu',
      source: 'membrii care au instruit sau au emis documente',
    });
  });

  it('adds the durations of the semester’s trainings, once each, a missing one as 0', () => {
    const report = computeItmReport(
      sources({
        trainings: [
          training({ durationMinutes: 90 }),
          training({ durationMinutes: 45 }),
          training({ durationMinutes: null }),
          training({ durationMinutes: 600, heldOn: '2027-01-01' }),
        ],
      }),
      null
    );
    expect(rowOf(report).cells.hours).toMatchObject({
      value: 2.3,
      source: '3 instruiri, 2,3 h; 1 instruire fără durată, la 0 h',
    });
  });

  it('gives a client with no work in the semester zeros', () => {
    const { cells } = rowOf(computeItmReport(sources(), null));
    expect(cells.hours).toMatchObject({ value: 0, source: 'nicio instruire SSM în semestru' });
    expect(cells.participants.value).toBe(0);
    expect(cells.minorAccidents.value).toBe(0);
    expect(cells.controls).toEqual({
      value: null,
      computed: null,
      source: null,
      overridden: false,
    });
  });
});

describe('overrides', () => {
  it('shows a typed value over the computed one, an emptied cell as null', () => {
    const report = computeItmReport(
      sources(),
      stored({
        overrides: {
          rows: {},
          cells: { [ids.alfa]: { hours: 12.5, caen: null, controls: 'tematic' } },
        },
      })
    );
    const { cells } = rowOf(report);
    expect(cells.hours).toMatchObject({ value: 12.5, computed: 0, overridden: true });
    expect(cells.caen).toMatchObject({ value: null, computed: '0119', overridden: true });
    expect(cells.controls).toMatchObject({ value: 'tematic', computed: null, overridden: true });
  });

  it('ignores a stored value that no longer fits its column', () => {
    const report = computeItmReport(
      sources(),
      stored({ overrides: { rows: {}, cells: { [ids.alfa]: { employees: 'many' } } } })
    );
    expect(rowOf(report).cells.employees).toMatchObject({ value: 0, overridden: false });
  });

  it('ignores the overrides of a client no longer in the report', () => {
    const report = computeItmReport(
      sources(),
      stored({ overrides: { rows: { [ids.beta]: true }, cells: { [ids.beta]: { hours: 3 } } } })
    );
    expect(report.rows.map((row) => row.clientId)).toEqual([ids.alfa]);
  });
});

describe('the TOTAL row', () => {
  const twoClients = sources({
    clients: [
      client(),
      client({ id: ids.beta, legalName: 'Beta SRL' }),
      client({ id: ids.gama, legalName: 'Gama SRL', contract: null }),
    ],
  });
  const overrides = {
    rows: {},
    cells: {
      [ids.alfa]: { hours: 0.1, people: 'Ana Pop, Ion Ionescu', minorAccidents: 2 },
      [ids.beta]: { hours: 0.2, people: 'POP Ana', occupationalDiseases: 1 },
      [ids.gama]: { hours: 5, people: 'Dan Stan', minorAccidents: 7 },
    },
  };

  it('sums the included rows, hours in tenths, people as distinct names', () => {
    const report = computeItmReport(twoClients, stored({ format: 'timis', overrides }));
    expect(report.totals).toEqual({
      eventsYes: 3,
      eventsNo: 0,
      minorAccidents: 2,
      workAccidents: 0,
      commuteAccidents: 0,
      dangerousIncidents: 0,
      occupationalDiseases: 1,
      people: 2,
      hours: 0.3,
    });
  });

  it('leaves Da and Nu out where the format marks an X', () => {
    const report = computeItmReport(twoClients, stored({ format: 'standard', overrides }));
    expect(report.totals).toMatchObject({ eventsYes: null, eventsNo: null, hours: 0.3 });
  });

  it('says where Nu comes from in each kind of format', () => {
    const source = (format: 'standard' | 'timis' | 'caras_severin') =>
      rowOf(computeItmReport(twoClients, stored({ format }))).cells.eventsNo.source;
    expect(source('timis')).toBe('mereu 0');
    expect(source('standard')).toBe('X când coloana 6 e 0');
    expect(source('caras_severin')).toBe('NU când coloana 6 e 0');
  });

  it('keeps a value typed for Nu out of a format that marks an X', () => {
    const typed = { rows: {}, cells: { [ids.alfa]: { eventsNo: 2 } } };
    const nu = (format: 'standard' | 'timis') =>
      rowOf(computeItmReport(twoClients, stored({ format, overrides: typed }))).cells.eventsNo;
    expect(nu('standard')).toMatchObject({ value: 0, overridden: false });
    expect(nu('timis')).toMatchObject({ value: 2, overridden: true });
  });
});

describe('the report', () => {
  it('takes the default format of the county, and its header from the organization', () => {
    const report = computeItmReport(sources(), null);
    expect(report).toMatchObject({
      semester,
      format: 'timis',
      defaultFormat: 'timis',
      countyFormat: 'timis',
      offeredFormats: ['timis', 'standard'],
      deadline: '2027-01-15',
      state: 'draft',
      sentOn: null,
      frozenAt: null,
    });
    expect(report.header).toMatchObject({ organizationName: 'S.C. Safety S.R.L.', missing: [] });
    expect(() => itmReportSchema.parse(report)).not.toThrow();
  });

  it('lists what the header lacks', () => {
    const base = sources();
    const report = computeItmReport(
      {
        ...base,
        organization: {
          ...base.organization,
          legal_name: null,
          postal_code: null,
          email: ' ',
          county_code: 'BV',
        },
      },
      null
    );
    expect(report.header.organizationName).toBe('Safety');
    expect(report.header.missing).toEqual(['postalCode', 'email']);
    expect(report).toMatchObject({ format: 'standard', countyFormat: 'brasov' });
  });

  it('gives a report with no rows when no client was served', () => {
    const report = computeItmReport(sources({ clients: [] }), null);
    expect(report.rows).toEqual([]);
    expect(report.totals.hours).toBe(0);
  });

  it('draws the file from the included rows as shown', () => {
    const report = computeItmReport(
      sources({ clients: [client(), client({ id: ids.beta, contract: null })] }),
      stored({
        reportNumber: '12',
        reportDate: '2027-01-10',
        overrides: { rows: {}, cells: { [ids.alfa]: { hours: 4 } } },
      })
    );
    const document = toItmReportDocument(report);
    expect(document).toMatchObject({
      semester,
      format: 'timis',
      reportNumber: '12',
      reportDate: '2027-01-10',
      totals: report.totals,
    });
    expect(document.header).not.toHaveProperty('missing');
    expect(document.rows).toHaveLength(1);
    expect(document.rows[0]).toMatchObject({
      clientId: ids.alfa,
      values: { beneficiary: 'Alfa Construct S.R.L.', hours: 4, controls: null },
    });
  });
});

function training(overrides: Partial<ItmReportSources['trainings'][number]> = {}) {
  return {
    clientId: ids.alfa,
    heldOn: '2026-10-01',
    durationMinutes: 60,
    trainerName: null,
    trainerAccountIds: [],
    attendeeIds: [],
    ...overrides,
  };
}

function issue(typeKey: string, overrides: Partial<ItmReportSources['issues'][number]> = {}) {
  return {
    clientId: ids.alfa,
    typeKey,
    issuedAt: inSemester,
    issuedBy: null,
    workAccidentCaseId: null,
    ...overrides,
  };
}
