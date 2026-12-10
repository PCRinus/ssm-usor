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
  ...overrides,
});

const sources = (overrides: Partial<ItmReportSources> = {}): ItmReportSources => ({
  semester,
  organization: {
    name: 'Safety',
    legalName: 'S.C. Safety S.R.L.',
    countyCode: 'TM',
    locality: 'Timișoara',
    addressLine: 'Str. Lungă 5',
    postalCode: '300001',
    phone: '0722 776 011',
    email: 'office@safety.example',
    cui: '1590082',
    tradeRegisterNumber: 'J35/535/2022',
    tradeRegisterDate: '2022-03-01',
    authorizationCertificateNumber: '17664',
    authorizationCertificateDate: '2022-09-30',
    legalRepresentativeName: 'Maria Popescu',
    legalRepresentativeRole: 'Administrator',
    headOfServiceName: 'Ion Ionescu',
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
  sentOn: null,
  registrationNumber: null,
  frozenAt: null,
  ...overrides,
});

const rowOf = (report: ReturnType<typeof computeItmReport>, clientId = ids.alfa) =>
  report.rows.find((row) => row.clientId === clientId)!;

describe('which clients', () => {
  const included = (overrides: Partial<ReportClient>) =>
    clientInclusion(client(overrides), semester);

  it('serves a client from its contract, a renewing one with no end', () => {
    expect(included({})).toEqual({
      listed: true,
      included: true,
      source: 'contract din 01.03.2025',
    });
  });

  it('ends a contract that does not renew on its start plus its duration, less a day', () => {
    const ended = { startDate: '2025-07-01', durationMonths: 12, renewsAutomatically: false };
    expect(included({ contract: ended })).toEqual({
      listed: true,
      included: false,
      source: 'contract 01.07.2025 – 30.06.2026',
    });
    expect(included({ contract: { ...ended, startDate: '2025-07-02' } })).toMatchObject({
      included: true,
      source: 'contract 02.07.2025 – 01.07.2026',
    });
  });

  it('leaves out a contract that starts after the semester', () => {
    const later = { startDate: '2027-01-01', durationMonths: 12, renewsAutomatically: true };
    expect(included({ contract: later }).included).toBe(false);
    expect(included({ contract: { ...later, startDate: '2026-12-31' } }).included).toBe(true);
  });

  it('serves an archived client up to its archive day, by the Romanian calendar', () => {
    expect(included({ archivedAt: '2026-09-10T10:00:00Z' })).toEqual({
      listed: true,
      included: true,
      source: 'contract din 01.03.2025, arhivat la 10.09.2026',
    });
    expect(included({ archivedAt: firstMoment })).toMatchObject({ listed: true, included: true });
    expect(included({ archivedAt: beforeSemester })).toEqual({
      listed: false,
      included: false,
      source: 'arhivat la 30.06.2026',
    });
  });

  it('serves a client without a contract from its first recorded work', () => {
    expect(included({ contract: null, firstWorkOn: '2025-11-01' })).toEqual({
      listed: true,
      included: true,
      source: 'fără contract, activitate din 01.11.2025',
    });
    expect(included({ contract: null, firstWorkOn: '2026-12-31' }).included).toBe(true);
  });

  it('lists a client without a contract or recorded work, left out', () => {
    expect(included({ contract: null })).toEqual({
      listed: true,
      included: false,
      source: 'fără contract, nicio activitate înregistrată',
    });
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

  it('counts the employees on the semester’s last day, archived rows aside', () => {
    const employee = (
      id: string,
      hiredAt: string,
      terminatedAt: string | null,
      archivedAt = null
    ) => ({
      id,
      clientId: ids.alfa,
      hiredAt,
      terminatedAt,
      archivedAt,
    });
    const report = computeItmReport(
      sources({
        employees: [
          employee('e1', '2020-01-01', null),
          employee('e2', '2026-12-31', null),
          employee('e3', '2026-03-01', '2027-01-02'),
          employee('e4', '2026-03-01', '2026-12-31'),
          employee('e5', '2027-01-01', null),
          { ...employee('e6', '2020-01-01', null), archivedAt: '2026-10-01T10:00:00Z' as never },
          { ...employee('e7', '2020-01-01', null), clientId: ids.beta },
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
            clientId: ids.alfa,
            hiredAt: '2020-01-01',
            terminatedAt: null,
            archivedAt: '2026-08-01T00:00:00Z',
          },
        ],
        trainings: [
          training({ attendeeIds: ['e1', 'e2', 'e9'] }),
          training({ attendeeIds: ['e2', 'e3'] }),
          training({ heldOn: '2026-06-30', attendeeIds: ['e4'] }),
        ],
        testResults: [
          { clientId: ids.alfa, employeeId: 'e3', takenOn: '2026-07-01' },
          { clientId: ids.alfa, employeeId: 'e5', takenOn: '2026-12-31' },
          { clientId: ids.alfa, employeeId: 'e6', takenOn: '2027-01-01' },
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
        testResults: [{ clientId: ids.alfa, employeeId: 'e1', takenOn: '2026-08-01' }],
        dutiesAcknowledgedAt: [{ clientId: ids.alfa, signedAt: lastMoment }],
        accidentStepsDone: [{ clientId: ids.alfa, completedAt: inSemester }],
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
    const accident = (overrides: Partial<ReportAccidentCase> = {}): ReportAccidentCase => ({
      id: 'case',
      clientId: ids.alfa,
      occurredAt: inSemester,
      kind: 'accident',
      ending: 'none',
      victims: [],
      ...overrides,
    });
    const victim = (
      consequence: ReportAccidentCase['victims'][number]['consequence'],
      registeringEmployerName: string | null = null,
      fiamAnswers: unknown = {}
    ) => ({ consequence, registeringEmployerName, fiamAnswers });

    it.each([
      ['temporary incapacity', [victim('minor'), victim('temporary_incapacity')], 'workAccidents'],
      ['death', [victim('death')], 'workAccidents'],
      ['invalidity', [victim('confirmed_invalidity')], 'workAccidents'],
      ['every consequence minor', [victim('minor'), victim('minor')], 'minorAccidents'],
      ['minor and not yet known', [victim('minor'), victim('unknown')], 'minorAccidents'],
      ['no consequence known yet', [victim('unknown')], 'unknownConsequence'],
      ['no victim recorded', [], 'noVictim'],
      ['only victims of another employer', [victim('death', 'Beta SRL')], null],
      [
        'another employer’s victim worse than ours',
        [victim('death', 'Beta SRL'), victim('minor')],
        'minorAccidents',
      ],
    ] as const)('places an accident with %s', (_, victims, place) => {
      expect(eventPlace(accident({ victims: [...victims] }))).toBe(place);
    });

    it('places commuting and road cases in col. 10 whatever the consequence', () => {
      expect(eventPlace(accident({ kind: 'commute', victims: [victim('unknown')] }))).toBe(
        'commuteAccidents'
      );
      expect(eventPlace(accident({ kind: 'road', victims: [victim('death')] }))).toBe(
        'commuteAccidents'
      );
    });

    it('places a dangerous incident in col. 11 and a disappearance in the remarks', () => {
      expect(eventPlace(accident({ kind: 'dangerous_incident' }))).toBe('dangerousIncidents');
      expect(eventPlace(accident({ kind: 'missing_person', victims: [victim('unknown')] }))).toBe(
        'missingPerson'
      );
    });

    it('counts a case ended as no work accident or as an archived declaration nowhere', () => {
      for (const ending of ['not_work_accident', 'declaration_archived'] as const) {
        expect(eventPlace(accident({ ending, victims: [victim('death')] }))).toBeNull();
        expect(eventPlace(accident({ ending, kind: 'dangerous_incident' }))).toBeNull();
      }
      expect(eventPlace(accident({ ending: 'registered', victims: [victim('minor')] }))).toBe(
        'minorAccidents'
      );
    });

    const [workerCause, otherWorkerCause] = fiamCodeLists.workerCauses;
    const [equipmentCause] = fiamCodeLists.equipmentCauses;
    const fiam = {
      workerCauses: [fiamOptionKey(workerCause!), fiamOptionKey(otherWorkerCause!)],
      equipmentCauses: [fiamOptionKey(equipmentCause!)],
    };
    const cases = [
      accident({ id: 'a', victims: [victim('temporary_incapacity', null, fiam)] }),
      accident({
        id: 'b',
        victims: [victim('minor', null, { workerCauses: fiam.workerCauses.slice(0, 1) })],
      }),
      accident({ id: 'c', kind: 'commute', victims: [victim('minor')] }),
      accident({ id: 'd', kind: 'dangerous_incident' }),
      accident({ id: 'e', victims: [victim('unknown')] }),
      accident({ id: 'f' }),
      accident({ id: 'g', kind: 'missing_person', victims: [victim('unknown')] }),
      accident({ id: 'h', victims: [victim('death', 'Beta SRL')] }),
      accident({ id: 'i', occurredAt: beforeSemester, victims: [victim('death')] }),
      accident({ id: 'j', clientId: ids.beta, victims: [victim('death')] }),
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

    it('writes the causes chosen in the FIAMs, as text or as codes by the format', () => {
      const input = sources({ accidentCases: cases });
      expect(rowOf(computeItmReport(input, null)).cells.cause).toMatchObject({
        value: [workerCause!.label, otherWorkerCause!.label, equipmentCause!.label].join('; '),
        source: 'cauzele alese în FIAM',
      });
      expect(
        rowOf(computeItmReport(input, stored({ format: 'caras_severin' }))).cells.cause.value
      ).toBe(
        `23a.${workerCause!.code}; 23a.${otherWorkerCause!.code}; 23b.${equipmentCause!.code}`
      );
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
    const source = (format: 'standard' | 'timis') =>
      rowOf(computeItmReport(twoClients, stored({ format }))).cells.eventsNo.source;
    expect(source('timis')).toBe('mereu 0');
    expect(source('standard')).toBe('X când coloana 6 e 0');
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
          legalName: null,
          postalCode: null,
          email: ' ',
          countyCode: 'BH',
        },
      },
      null
    );
    expect(report.header.organizationName).toBe('Safety');
    expect(report.header.missing).toEqual(['postalCode', 'email']);
    expect(report).toMatchObject({ format: 'standard', countyFormat: 'bihor' });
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
