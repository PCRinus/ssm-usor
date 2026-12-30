import { describe, expect, it } from 'vitest';

import {
  blankRowsAfter,
  buildTrainingSheetData,
  commuteMeansPhrase,
  headerName,
  hoursOf,
  missingSheetDataOf,
  type SheetRecord,
  type TrainingSheetFacts,
  trainingSheetFileName,
  transcribedNote,
  transcriptionLine,
} from './sheet';

const workshop = { id: 'w1', name: 'Punct de lucru Str. Fabricii 3' };
const office = { id: 'w2', name: 'Sediul social' };

const record = (
  phase: SheetRecord['training']['phase'],
  heldOn: string,
  overrides: Partial<SheetRecord['training']> = {},
  admission: SheetRecord['admission'] = null,
  origin: SheetRecord['source'] = 'app'
): SheetRecord => ({
  source: origin,
  occupation: 'Sudor',
  admission,
  training: {
    domain: 'ssm',
    phase,
    heldOn,
    durationMinutes: 120,
    material: `I.P.S.S.M. Art. 1 – 60 (${heldOn})`,
    trainer: { name: 'Ion POP', jobTitle: 'Șef atelier' },
    verifier: { name: 'Dan MARIN', jobTitle: 'Inspector SSM' },
    supplementaryReason: null,
    createdAt: `${heldOn}T10:00:00+00:00`,
    ...overrides,
  },
});

const facts: TrainingSheetFacts = {
  domain: 'ssm',
  branding: true,
  client: { legalName: 'S.C. CLIENT DEMO S.R.L.', activeWorkplaces: [workshop, office] },
  employee: {
    lastName: 'Ștefănescu',
    firstName: 'Ana Maria',
    employeeNumber: '0042',
    contractTitle: 'Sudor',
    homeAddress: 'Str. Lungă 12, Timișoara',
    birthDate: '1988-03-14',
    birthPlace: 'Lugoj',
    bloodGroup: 'A(II)',
    rhFactor: '+',
    qualification: null,
    education: 'Liceu',
    authorizations: null,
    commuteRoute: 'Str. Lungă – Str. Fabricii, cu autobuzul 33.',
    commuteMeans: ['public_transport'],
    commuteMeansOther: null,
    commuteMinutes: 25,
    workplace: workshop,
    position: { name: 'Sudor', workZone: 'Atelier' },
  },
  testResults: [],
  records: [
    record('periodic', '2026-07-02', { durationMinutes: 90 }),
    record('introductory_general', '2026-01-05', {
      durationMinutes: 240,
      trainer: { name: 'Dan MARIN', jobTitle: 'Inspector SSM' },
    }),
    record(
      'workplace',
      '2026-01-06',
      { durationMinutes: 240 },
      { admittedOn: '2026-01-06', name: 'Ion POP', jobTitle: 'Șef atelier' }
    ),
    record('periodic', '2026-04-03'),
    record('supplementary', '2026-05-18', {
      durationMinutes: 60,
      material: 'IP Sudură Art. 31 – 42.',
      supplementaryReason: 'after_accident',
    }),
  ],
};

describe('missingSheetDataOf', () => {
  it('asks the occupational safety sheet for the route, and either sheet for the workplace at a client with several', () => {
    const lacking: TrainingSheetFacts = {
      ...facts,
      employee: { ...facts.employee, commuteRoute: '  ', workplace: null },
    };
    expect(missingSheetDataOf(lacking)).toEqual(['employee.commute_route', 'employee.workplace']);
    expect(missingSheetDataOf({ ...lacking, domain: 'su' })).toEqual(['employee.workplace']);
  });

  it('needs no workplace where the client has one, and nothing else of an empty employee', () => {
    const bare: TrainingSheetFacts = {
      ...facts,
      client: { ...facts.client, activeWorkplaces: [workshop] },
      employee: {
        ...facts.employee,
        employeeNumber: null,
        homeAddress: null,
        birthDate: null,
        birthPlace: null,
        bloodGroup: null,
        rhFactor: null,
        education: null,
        commuteMinutes: null,
        workplace: null,
      },
      records: [],
    };
    expect(missingSheetDataOf(bare)).toEqual([]);
    expect(
      missingSheetDataOf({
        ...bare,
        domain: 'su',
        employee: { ...bare.employee, commuteRoute: null },
      })
    ).toEqual([]);
  });
});

describe('hoursOf', () => {
  it('prints whole hours bare and any other duration with one decimal and a comma', () => {
    expect([240, 120, 90, 30, 100, 45].map(hoursOf)).toEqual([
      '4',
      '2',
      '1,5',
      '0,5',
      '1,7',
      '0,8',
    ]);
  });
});

describe('buildTrainingSheetData', () => {
  it('prints the identification block from the employee, the position and the workplace', () => {
    expect(buildTrainingSheetData(facts).employee).toEqual({
      name: 'ȘTEFĂNESCU Ana Maria',
      headerName: 'ȘTEFĂNESCU Ana Maria',
      employeeNumber: '0042',
      bloodGroup: 'A(II) Rh+',
      homeAddress: 'Str. Lungă 12, Timișoara',
      birth: '14.03.1988, Lugoj',
      qualification: '',
      education: 'Liceu',
      contractTitle: 'Sudor',
      workplace: 'Punct de lucru Str. Fabricii 3 – Atelier',
      authorizations: '',
      commute: 'Str. Lungă – Str. Fabricii, cu autobuzul 33 (25 de minute)',
    });
  });

  it('prints the means of transport on the commute line, after the route and before its duration', () => {
    const commute = (employee: Partial<TrainingSheetFacts['employee']>) =>
      buildTrainingSheetData({ ...facts, employee: { ...facts.employee, ...employee } }).employee
        .commute;
    const route = 'Str. Lungă – Str. Fabricii';

    expect(commute({ commuteRoute: route, commuteMeans: ['public_transport'] })).toBe(
      'Str. Lungă – Str. Fabricii, cu transportul public (25 de minute)'
    );
    expect(commute({ commuteRoute: route, commuteMeans: ['on_foot', 'public_transport'] })).toBe(
      'Str. Lungă – Str. Fabricii, pe jos și cu transportul public (25 de minute)'
    );
    expect(
      commute({
        commuteRoute: `${route}.`,
        commuteMeans: ['personal_car', 'employer_transport'],
        commuteMeansOther: 'Trenul de navetă',
        commuteMinutes: null,
      })
    ).toBe(
      'Str. Lungă – Str. Fabricii, cu mașina personală, cu transportul asigurat de angajator și cu trenul de navetă'
    );
    expect(commute({ commuteRoute: route, commuteMeans: [], commuteMeansOther: null })).toBe(
      'Str. Lungă – Str. Fabricii (25 de minute)'
    );
  });

  it('prints no means the route already names, as routes typed before the means had a field do', () => {
    const commute = (
      commuteRoute: string,
      commuteMeans: TrainingSheetFacts['employee']['commuteMeans']
    ) =>
      buildTrainingSheetData({
        ...facts,
        employee: { ...facts.employee, commuteRoute, commuteMeans },
      }).employee.commute;

    expect(commute('Str. Lungă – Str. Fabricii, cu autobuzul 33.', ['public_transport'])).toBe(
      'Str. Lungă – Str. Fabricii, cu autobuzul 33 (25 de minute)'
    );
    expect(
      commute('Autobuz 33: Piața Unirii - Calea Aradului - poarta fabricii', [
        'on_foot',
        'public_transport',
      ])
    ).toBe('Autobuz 33: Piața Unirii - Calea Aradului - poarta fabricii, pe jos (25 de minute)');
    expect(commute('Pe jos, pe Str. Lungă până la poarta fabricii', ['on_foot'])).toBe(
      'Pe jos, pe Str. Lungă până la poarta fabricii (25 de minute)'
    );
    expect(commute('Cu mașina firmei, pe DN 69', ['employer_transport'])).toBe(
      'Cu mașina firmei, pe DN 69 (25 de minute)'
    );
  });

  it('takes a street or a place for no means, and an employer vehicle for neither a car nor public transport', () => {
    expect(commuteMeansPhrase('Str. Mașinilor – poarta fabricii', ['personal_car'], null)).toBe(
      'cu mașina personală'
    );
    expect(
      commuteMeansPhrase('Str. Trenului – zona pietonală', ['on_foot', 'public_transport'], null)
    ).toBe('pe jos și cu transportul public');
    expect(
      commuteMeansPhrase('Cu microbuzul firmei până la poartă', ['public_transport'], null)
    ).toBe('cu transportul public');
    expect(
      commuteMeansPhrase('Cu mașina firmei, pe DN 69', ['personal_car', 'employer_transport'], null)
    ).toBe('cu mașina personală');
    expect(commuteMeansPhrase('Str. Lungă, cu mașina', ['personal_car'], null)).toBe('');
    expect(
      commuteMeansPhrase('Tramvaiul 4: Piața Unirii – Fabricii', ['public_transport'], null)
    ).toBe('');
  });

  it('prints a means typed apart that repeats a chosen one only once, and keeps no stray comma', () => {
    expect(commuteMeansPhrase('Str. Lungă', ['on_foot'], 'Pe jos')).toBe('pe jos');
    expect(commuteMeansPhrase('Str. Lungă', [], 'in tren')).toBe('in tren');
    expect(
      buildTrainingSheetData({
        ...facts,
        employee: {
          ...facts.employee,
          commuteRoute: 'Str. Lungă – Str. Fabricii,',
          commuteMeans: ['public_transport'],
        },
      }).employee.commute
    ).toBe('Str. Lungă – Str. Fabricii, cu transportul public (25 de minute)');
  });

  it('writes the means typed apart as it reads after the route, unless the route names it', () => {
    expect(commuteMeansPhrase('Str. Lungă – Str. Fabricii', [], 'Motocicleta')).toBe(
      'cu motocicleta'
    );
    expect(commuteMeansPhrase('Str. Lungă – Str. Fabricii', [], 'pe bac, peste Mureș')).toBe(
      'pe bac, peste Mureș'
    );
    expect(
      commuteMeansPhrase('Str. Lungă – Str. Fabricii, cu motocicleta', [], 'Motocicleta')
    ).toBe('');
    expect(commuteMeansPhrase(null, ['bicycle'], null)).toBe('cu bicicleta sau trotineta');
  });

  it('prints the only active workplace of an employee who has none, or the work zone alone', () => {
    const unplaced = { ...facts.employee, workplace: null };
    const single = buildTrainingSheetData({
      ...facts,
      client: { ...facts.client, activeWorkplaces: [office] },
      employee: unplaced,
    });
    expect(single.employee.workplace).toBe('Sediul social – Atelier');
    const none = buildTrainingSheetData({
      ...facts,
      client: { ...facts.client, activeWorkplaces: [] },
      employee: unplaced,
    });
    expect(none.employee.workplace).toBe('Atelier');
  });

  it('fills the hiring trainings and admission from their records, the names under the signatures', () => {
    const data = buildTrainingSheetData(facts);
    expect(data.hiring.introductory).toEqual({
      heldOn: '05.01.2026',
      hours: '4',
      trainer: 'Dan MARIN',
      trainerJobTitle: 'Inspector SSM',
      material: 'I.P.S.S.M. Art. 1 – 60 (2026-01-05)',
      occupation: 'Sudor',
      place: '',
      note: '',
    });
    expect(data.hiring.workplace.place).toBe('Punct de lucru Str. Fabricii 3 – Atelier');
    expect(data.admission).toEqual({
      admittedOn: '06.01.2026',
      name: 'Ion POP',
      jobTitle: 'Șef atelier',
      note: '',
    });
    expect(data.transcriptionLine).toBe('');
    expect(data.signers).toEqual({
      introductory: { trainer: 'Dan MARIN', verifier: 'Dan MARIN' },
      workplace: { trainer: 'Ion POP', verifier: 'Dan MARIN' },
    });
  });

  it('prints the periodic rows oldest first, and the supplementary ones apart with their reason', () => {
    const data = buildTrainingSheetData(facts);
    expect(data.periodic.map((row) => [row.heldOn, row.hours])).toEqual([
      ['03.04.2026', '2'],
      ['02.07.2026', '1,5'],
    ]);
    expect(data.periodic[0]).toMatchObject({
      occupation: 'Sudor',
      trainer: 'Ion POP',
      verifier: 'Dan MARIN',
    });
    expect(data.supplementary).toEqual([
      {
        heldOn: '18.05.2026',
        hours: '1',
        occupation: 'Sudor',
        material:
          'IP Sudură Art. 31 – 42 (motivul: reluarea activității după un accident de muncă)',
        trainer: 'Ion POP',
        verifier: 'Dan MARIN',
        note: '',
      },
    ]);
  });

  it('marks what a paper sheet was transcribed into, and prints the line on transcribed rows', () => {
    const data = buildTrainingSheetData({
      ...facts,
      records: [
        ...facts.records,
        record('periodic', '2025-10-01', {}, null, 'paper'),
        record(
          'workplace',
          '2025-01-06',
          {},
          { admittedOn: '2025-01-06', name: 'Ion POP', jobTitle: 'Șef atelier' },
          'paper'
        ),
      ],
    });
    expect(data.periodic.map((row) => [row.heldOn, row.note])).toEqual([
      ['01.10.2025', transcribedNote],
      ['03.04.2026', ''],
      ['02.07.2026', ''],
    ]);
    expect(data.hiring.workplace.note).toBe('');
    expect(data.admission.note).toBe('');
    expect(data.transcriptionLine).toBe(transcriptionLine);
    expect(transcribedNote).toBe('transcris; semnat pe hârtie');
  });

  it('marks a hiring block and its admission transcribed when the latest training of the phase is from paper', () => {
    const paperHiring = buildTrainingSheetData({
      ...facts,
      records: facts.records.map((each) => ({ ...each, source: 'paper' as const })),
    });
    expect(paperHiring.hiring.introductory.note).toBe(transcribedNote);
    expect(paperHiring.hiring.workplace.note).toBe(transcribedNote);
    expect(paperHiring.admission.note).toBe(transcribedNote);
    expect(paperHiring.supplementary[0]!.note).toBe(transcribedNote);
  });

  it('leaves blank what a paper training’s sheet does not write', () => {
    const missing = {
      durationMinutes: null,
      material: null,
      trainer: { name: null, jobTitle: null },
      verifier: null,
    };
    const data = buildTrainingSheetData({
      ...facts,
      records: [
        record('introductory_general', '2021-03-01', missing, null, 'paper'),
        record('periodic', '2022-04-11', missing, null, 'paper'),
        record(
          'supplementary',
          '2022-05-16',
          { ...missing, supplementaryReason: 'after_accident' },
          null,
          'paper'
        ),
      ],
    });
    expect(data.hiring.introductory).toMatchObject({
      heldOn: '01.03.2021',
      hours: '',
      trainer: '',
      trainerJobTitle: '',
      material: '',
      note: transcribedNote,
    });
    expect(data.signers.introductory).toEqual({ trainer: '', verifier: '' });
    expect(data.periodic[0]).toMatchObject({
      hours: '',
      material: '',
      trainer: '',
      verifier: '',
      note: transcribedNote,
    });
    expect(data.supplementary[0]!.material).toBe(
      '(motivul: reluarea activității după un accident de muncă)'
    );
  });

  it('leaves the hiring blocks blank before any training, and fills the table pages with blank rows', () => {
    const data = buildTrainingSheetData({ ...facts, records: [] });
    expect(Object.values(data.hiring.introductory).every((value) => value === '')).toBe(true);
    expect(data.hiring.workplace.place).toBe('Punct de lucru Str. Fabricii 3 – Atelier');
    expect(data.admission).toEqual({ admittedOn: '', name: '', jobTitle: '', note: '' });
    expect(data.signers.workplace).toEqual({ trainer: '', verifier: '' });
    expect(data.blankRows.periodic).toHaveLength(17);
    expect(data.blankRows.supplementary).toHaveLength(17);
  });

  it('puts the supplementary trainings among the periodic rows of the fire-safety sheet, its verifier the trainer', () => {
    const su: TrainingSheetFacts = {
      ...facts,
      domain: 'su',
      employee: { ...facts.employee, commuteRoute: null },
      records: facts.records.map((each) => ({
        ...each,
        training: {
          ...each.training,
          domain: 'su',
          verifier: null,
          supplementaryReason: each.training.supplementaryReason && 'absence_over_thirty_days',
        },
      })),
    };
    const data = buildTrainingSheetData(su);
    expect(data.periodic.map((row) => row.heldOn)).toEqual([
      '03.04.2026',
      '18.05.2026',
      '02.07.2026',
    ]);
    expect(data.periodic[1]!.material).toBe(
      'IP Sudură Art. 31 – 42 (motivul: absență de peste 30 de zile calendaristice)'
    );
    expect(data.supplementary).toEqual([]);
    expect(data.blankRows.supplementary).toEqual([]);
    expect(data.blankRows.periodic).toHaveLength(14);
    expect(data.signers.introductory).toEqual({ trainer: 'Dan MARIN', verifier: 'Dan MARIN' });
  });

  const result = (
    takenOn: string,
    overrides: Partial<TrainingSheetFacts['testResults'][number]> = {}
  ): TrainingSheetFacts['testResults'][number] => ({
    test: 'hiring',
    takenOn,
    material: 'Test de verificare a cunoștințelor la angajare (TASSM)',
    examiner: { name: 'Dan MARIN', jobTitle: 'Inspector SSM' },
    createdAt: `${takenOn}T12:00:00+00:00`,
    ...overrides,
  });

  it("prints the occupational safety results in annex 11's test block, oldest first, blank rows to five", () => {
    const data = buildTrainingSheetData({
      ...facts,
      testResults: [result('2026-03-01', { examiner: null }), result('2026-01-06')],
    });
    expect(data.testResults).toEqual([
      {
        date: '06.01.2026',
        material: 'Test de verificare a cunoștințelor la angajare (TASSM)',
        grade: 'Admis',
        examiner: 'Dan MARIN, Inspector SSM',
      },
      {
        date: '01.03.2026',
        material: 'Test de verificare a cunoștințelor la angajare (TASSM)',
        grade: 'Admis',
        examiner: '',
      },
    ]);
    expect(data.blankRows.testResults).toHaveLength(3);
    expect(data.periodic).toHaveLength(2);
    expect(buildTrainingSheetData({ ...facts, records: [] }).blankRows.testResults).toHaveLength(5);
  });

  it('prints a fire-safety pass as a periodic row among the trainings, the examiner as the trainer', () => {
    const data = buildTrainingSheetData({
      ...facts,
      domain: 'su',
      testResults: [
        result('2026-05-01', {
          test: 'annual',
          material: 'Verificare anuală pe bază de test (TPSU)',
          examiner: { name: 'Radu STAN', jobTitle: 'Cadru tehnic PSI' },
        }),
      ],
    });
    expect(data.testResults).toEqual([]);
    expect(data.blankRows.testResults).toEqual([]);
    expect(data.periodic.map((row) => row.heldOn)).toEqual([
      '03.04.2026',
      '01.05.2026',
      '18.05.2026',
      '02.07.2026',
    ]);
    expect(data.periodic[1]).toEqual({
      heldOn: '01.05.2026',
      hours: '',
      occupation: 'Sudor',
      material: 'Verificare anuală pe bază de test (TPSU): admis',
      trainer: 'Radu STAN',
      verifier: '',
      note: '',
    });
  });

  it('refuses facts the readiness turns down', () => {
    expect(() =>
      buildTrainingSheetData({ ...facts, employee: { ...facts.employee, commuteRoute: null } })
    ).toThrow('employee.commute_route');
  });
});

describe('blankRowsAfter', () => {
  const row = (material: string) => ({
    heldOn: '03.04.2026',
    hours: '2',
    occupation: 'Sudor',
    material,
    trainer: 'Ion POP',
    verifier: '',
    note: '',
  });

  it('fills the rest of the page, and of the next page once the rows run onto it', () => {
    expect(blankRowsAfter([row('Art. 1 – 60')], 'ssm')).toHaveLength(16);
    expect(
      blankRowsAfter(
        Array.from({ length: 17 }, () => row('Art. 1 – 60')),
        'ssm'
      )
    ).toHaveLength(0);
    expect(
      blankRowsAfter(
        Array.from({ length: 18 }, () => row('Art. 1 – 60')),
        'su'
      )
    ).toHaveLength(17);
  });

  it('counts a row whose material runs over several lines as taller', () => {
    const long = row('I.P.S.S.M. Art. 1 – 60; '.repeat(8));
    expect(blankRowsAfter([long], 'ssm').length).toBeLessThan(16);
  });
});

describe('trainingSheetFileName', () => {
  it('names the file in ASCII after the domain and the employee', () => {
    expect(trainingSheetFileName('ssm', { lastName: 'Popescu', firstName: 'Ion' })).toBe(
      'Fisa-SSM-Popescu-Ion.pdf'
    );
    expect(
      trainingSheetFileName('su', { lastName: 'Ștefănescu-Țurcanu', firstName: 'ana maria' })
    ).toBe('Fisa-SU-Stefanescu-Turcanu-Ana-Maria.pdf');
  });
});

describe('headerName', () => {
  it('keeps a name that fits the running header whole', () => {
    const name = 'CONSTANTINESCU-MUNTEANU-POPOVICIU Alexandra-Ioana-Maria-Magdalena';
    expect(headerName(name, 'ssm')).toBe(name);
  });

  it('cuts a name too long for the line with an ellipsis, a little more for the longer prefix', () => {
    const name = `${'CONSTANTINESCU-MUNTEANU-POPOVICIU-VLĂDESCU '.repeat(3)}Alexandra-Ioana`;
    const ssm = headerName(name, 'ssm');
    const su = headerName(name, 'su');
    expect(ssm.endsWith('…')).toBe(true);
    expect(name.startsWith(ssm.slice(0, -1))).toBe(true);
    expect(su.length).toBeGreaterThanOrEqual(ssm.length);
  });
});
