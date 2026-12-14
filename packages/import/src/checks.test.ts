import { describe, expect, it } from 'vitest';

import {
  checkAllowedValues,
  checkDuplicates,
  checkIdentifiers,
  checkMissing,
  checkQuotes,
  checkReferences,
  checkRegistrations,
  lookUpRegistrations,
  withChecks,
} from './checks';
import type { Proposal } from './proposal';
import { fromWire } from './reading';
import { files, wireAnswer } from './test/fixtures';

const proposal = () => fromWire(wireAnswer());

const codes = (flags: { path: string; code: string }[]) =>
  flags.map((flag) => `${flag.path} ${flag.code}`);

describe('checkQuotes', () => {
  it('passes quotes found in their files, despite pipes, case and diacritics', () => {
    expect(checkQuotes(proposal(), files)).toEqual([]);
  });

  it('flags a quote that is not in its file, and a file that is not in the import', () => {
    const value = proposal();
    value.client.caenCode.options[0]!.sources = [
      { file: 'Dosar/Decizia 1.docx', quote: 'cod CAEN 5610' },
      { file: 'Dosar/Lipsă.docx', quote: 'cod CAEN 1071' },
    ];

    expect(checkQuotes(value, files)).toEqual([
      { path: 'client.caenCode.options.0.sources.0', code: 'quote_not_found' },
      {
        path: 'client.caenCode.options.0.sources.1',
        code: 'file_not_found',
        detail: 'Dosar/Lipsă.docx',
      },
    ]);
  });

  it('takes every way a company’s documents write its form as quoting its one name', () => {
    const answer = wireAnswer();
    const spellings = [
      'SOCIETATE PROFESIONALA NOTARIALA STANCIUC',
      'S.P.N. / STANCIUC',
      'SPN STANCIUC',
    ];
    answer.facts = [
      ...answer.facts.filter((fact) => fact.field !== 'client.legalName'),
      ...spellings.map((written, index) => ({
        field: 'client.legalName',
        value: written,
        file: `Dosar/${index}.docx`,
        quote: written,
        otherCompany: '',
      })),
    ];
    const value = fromWire(answer);
    const texts = Object.fromEntries(
      spellings.map((written, index) => [`Dosar/${index}.docx`, `Beneficiar: ${written}`])
    );

    expect(value.client.legalName.options).toHaveLength(1);
    expect(
      codes(checkQuotes(value, { ...files, ...texts })).filter((flag) =>
        flag.startsWith('client.legalName')
      )
    ).toEqual([]);
  });

  it('flags an equipment entry whose quote does not name its item or its duration', () => {
    const value = proposal();
    const decision = 'Dosar/Decizia 1.docx';
    const entry = value.protectiveEquipment[0]!;
    value.protectiveEquipment = [
      { ...entry, sources: [{ file: decision, quote: 'Brutar, Vânzător' }] },
      { ...entry, durationMonths: 12 },
      { ...entry, durationMonths: null },
      { ...entry, item: 'Manusi termorezistente', spelling: {} },
    ];

    expect(codes(checkQuotes(value, files))).toEqual([
      'protectiveEquipment.0.sources.0 value_not_in_quote',
      'protectiveEquipment.1.sources.0 value_not_in_quote',
    ]);
  });

  it('reads a duration in years as twelve months each', () => {
    const value = proposal();
    const entry = value.protectiveEquipment[0]!;
    const quoted = (quote: string, durationMonths: number) => ({
      ...entry,
      durationMonths,
      sources: [{ file: 'Dosar/Ani.docx', quote }],
    });
    value.protectiveEquipment = [
      quoted('Mănuși termorezistente | 1 an', 12),
      quoted('Mănuși termorezistente | 2 ani', 24),
      quoted('Mănuși termorezistente, un an', 12),
      quoted('Mănuși termorezistente | 12 luni', 12),
      quoted('Mănuși termorezistente | 1 an', 1),
      quoted('Mănuși termorezistente | 2 ani', 2),
      quoted('Mănuși termorezistente | 1,5 ani', 18),
      quoted('Mănuși termorezistente | 20 de ani', 240),
      quoted('Mănuși termorezistente | 24 de luni', 24),
      quoted('Mănuși termorezistente | 1,5 ani', 1),
    ];
    const withYears = { ...files, 'Dosar/Ani.docx': null };

    expect(codes(checkQuotes(value, withYears))).toEqual([
      'protectiveEquipment.4.sources.0 value_not_in_quote',
      'protectiveEquipment.5.sources.0 value_not_in_quote',
      'protectiveEquipment.9.sources.0 value_not_in_quote',
    ]);
  });

  it('flags a quote that is found but does not hold its value', () => {
    const value = proposal();
    const decision = 'Dosar/Decizia 1.docx';
    value.client.cui.options[0]!.value = '12345675';
    value.client.legalRepresentativeName.options[0]!.value = 'Vasilescu Mihai';
    value.trainingSchedule.workerTrainingIntervalMonths.options[0]!.value = 1;
    value.trainingSchedule.periodicTrainingMinutes.options[0]!.sources = [
      { file: decision, quote: 'cu durata de 60 de minute' },
    ];
    value.responsiblePersons[0]!.sources = [
      { file: decision, quote: 'conducător al locului de muncă' },
    ];
    value.employees[0]!.cnp = '1850315350011';
    value.employees[0]!.sources.push({ file: 'Dosar/Fișa.jpg', quote: 'CNP 1850315350011' });

    expect(codes(checkQuotes(value, { ...files, 'Dosar/Fișa.jpg': null }))).toEqual([
      'client.cui.options.0.sources.0 value_not_in_quote',
      'client.legalRepresentativeName.options.0.sources.0 value_not_in_quote',
      'trainingSchedule.workerTrainingIntervalMonths.options.0.sources.0 value_not_in_quote',
      'responsiblePersons.0.sources.0 value_not_in_quote',
    ]);
  });

  it('takes a number written out, and a duration in hours for its minutes', () => {
    const value = proposal();
    value.trainingSchedule.workerTrainingIntervalMonths.options[0]!.value = 12;
    value.trainingSchedule.workerTrainingIntervalMonths.options[0]!.sources = [
      { file: 'Dosar/Fișa.jpg', quote: 'instruirea periodică se face anual' },
    ];
    value.trainingSchedule.periodicTrainingMinutes.options[0]!.value = 120;
    value.trainingSchedule.periodicTrainingMinutes.options[0]!.sources = [
      { file: 'Dosar/Fișa.jpg', quote: 'cu durata de 2 ore' },
    ];

    expect(checkQuotes(value, { ...files, 'Dosar/Fișa.jpg': null })).toEqual([]);
  });

  it('reads a training interval in years as twelve months each', () => {
    const value = proposal();
    value.trainingSchedule.workerTrainingIntervalMonths.options[0]!.value = 12;
    value.trainingSchedule.workerTrainingIntervalMonths.options[0]!.sources = [
      { file: 'Dosar/Fișa.jpg', quote: 'personalul de execuție o dată la 1 an' },
    ];

    expect(checkQuotes(value, { ...files, 'Dosar/Fișa.jpg': null })).toEqual([]);

    value.trainingSchedule.workerTrainingIntervalMonths.options[0]!.value = 1;
    expect(codes(checkQuotes(value, { ...files, 'Dosar/Fișa.jpg': null }))).toContain(
      'trainingSchedule.workerTrainingIntervalMonths.options.0.sources.0 value_not_in_quote'
    );
  });

  it('takes a training interval the themes write in words beside other numbers', () => {
    const value = proposal();
    value.trainingSchedule.workerTrainingIntervalMonths.options[0]!.value = 3;
    value.trainingSchedule.workerTrainingIntervalMonths.options[0]!.sources = [
      { file: 'Dosar/Fișa.jpg', quote: 'FUNCTIA : SOFER … 2 ore … PERIODICITATE : TRIMESTRIAL' },
    ];

    expect(checkQuotes(value, { ...files, 'Dosar/Fișa.jpg': null })).toEqual([]);
  });

  it('flags a file named like an object’s own property as not found', () => {
    const value = proposal();
    value.client.caenCode.options[0]!.sources = [{ file: 'constructor', quote: 'cod CAEN 1071' }];

    expect(checkQuotes(value, files)).toEqual([
      {
        path: 'client.caenCode.options.0.sources.0',
        code: 'file_not_found',
        detail: 'constructor',
      },
    ]);
  });

  it('checks each of a workplace’s fire-safety values against its own passage', () => {
    const value = proposal();
    const fire = 'Dosar/PSI/Lista mijloace.doc';
    value.workplaces[0]!.floorAreaM2 = 1200;
    value.workplaces[0]!.fieldSources.assemblyPoint = [{ file: fire, quote: 'punct de întâlnire' }];

    expect(codes(checkQuotes(value, files))).toEqual([
      'workplaces.0.floorAreaM2.sources.0 value_not_in_quote',
      'workplaces.0.assemblyPoint.sources.0 quote_not_found',
    ]);
  });

  it('checks each role of a person and a post’s category and activities against their own passages', () => {
    const value = proposal();
    const decision = 'Dosar/Decizia 1.docx';
    value.responsiblePersons[0]!.roleSources.first_aid = [
      { file: decision, quote: 'lucrător desemnat pentru acordarea primului ajutor' },
      { file: decision, quote: 'responsabil cu primul ajutor' },
    ];
    value.responsiblePersons[0]!.roleSources.imminent_danger = [{ file: '', quote: '' }];
    value.jobPositions[1]!.fieldSources.activities = [
      { file: decision, quote: 'vinde produsele de panificație' },
    ];

    expect(checkQuotes(value, files)).toEqual([
      { path: 'jobPositions.1.activities.sources.0', code: 'quote_not_found' },
      { path: 'responsiblePersons.0.roles.first_aid.sources.1', code: 'quote_not_found' },
      {
        path: 'responsiblePersons.0.roles.imminent_danger.sources.0',
        code: 'file_not_found',
        detail: '',
      },
    ]);
  });

  it('leaves a file without text unchecked', () => {
    expect(checkQuotes(proposal(), { ...files, 'Dosar/Decizia 1.docx': null })).toEqual([]);
  });
});

describe('checkIdentifiers', () => {
  it('flags a CUI with a wrong control digit', () => {
    const value = proposal();
    value.client.cui.options.push({ ...value.client.cui.options[0]!, value: '12345675' });

    expect(codes(checkIdentifiers(value))).toEqual(['client.cui.options.1 invalid_cui']);
  });

  it('flags a CNP that fails its checksum or disagrees with the birth date', () => {
    const value = proposal();
    const employee = value.employees[0]!;
    value.employees.push(
      { ...employee, cnp: '1850315350013' },
      { ...employee, cnp: '1850315350012', birthDate: '1985-03-16' },
      { ...employee, cnp: '1850315350012', birthDate: '1985-03-15' }
    );

    expect(checkIdentifiers(value)).toEqual([
      { path: 'employees.1.cnp', code: 'invalid_cnp' },
      { path: 'employees.2.cnp', code: 'cnp_birth_date_mismatch', detail: '1985-03-15' },
    ]);
  });
});

describe('checkAllowedValues', () => {
  it('passes the values the app accepts', () => {
    expect(checkAllowedValues(proposal())).toEqual([]);
  });

  it('flags values outside the database’s enums and ranges', () => {
    const value = proposal();
    const option = value.client.countyCode.options[0]!;
    value.client.countyCode.options[0] = { ...option, value: 'Banat' };
    value.client.contactEmail.options.push({ ...option, value: 'office@' });
    value.trainingSchedule.periodicTrainingMinutes.options[0]!.value = 45;
    value.fireSafety.smokingPolicy.options[0]!.value = 'allowed';
    value.fireSafety.wasteKinds.options[0]!.value = 'menajere; x';
    value.fireSafety.wasteCollectors.options[0]!.value = 'x'.repeat(161);
    value.jobPositions[0]!.trainingIntervalMonths = 12;
    value.fireEquipment[0]!.kind = 'sand_box';
    Object.assign(value.workplaces[0]!, {
      kind: 'hală',
      floorAreaM2: 0,
      extinguisherNorm: '1/200 mp',
      assemblyPoint: 'x',
    });

    expect(codes(checkAllowedValues(value))).toEqual([
      'client.countyCode.options.0 value_not_allowed',
      'client.contactEmail.options.0 value_not_allowed',
      'trainingSchedule.periodicTrainingMinutes.options.0 value_not_allowed',
      'fireSafety.smokingPolicy.options.0 value_not_allowed',
      'fireSafety.wasteKinds.options.0 value_not_allowed',
      'fireSafety.wasteCollectors.options.0 value_not_allowed',
      'workplaces.0.kind value_not_allowed',
      'workplaces.0.floorAreaM2 value_not_allowed',
      'workplaces.0.extinguisherNorm value_not_allowed',
      'workplaces.0.assemblyPoint value_not_allowed',
      'jobPositions.0.trainingIntervalMonths value_not_allowed',
      'fireEquipment.0.capacity value_not_allowed',
      'fireEquipment.0.agent value_not_allowed',
    ]);
  });

  it('takes a schedule interval only from the list the app offers its category', () => {
    const value = proposal();
    const option = value.trainingSchedule.workerTrainingIntervalMonths.options[0]!;
    value.trainingSchedule.workerTrainingIntervalMonths.options = [{ ...option, value: 5 }];
    value.trainingSchedule.administrativeTrainingIntervalMonths.options = [{ ...option, value: 5 }];
    value.fireSafety.workerTrainingIntervalMonths.options = [{ ...option, value: 5 }];
    value.fireSafety.administrativeTrainingIntervalMonths.options = [{ ...option, value: 12 }];

    expect(codes(checkAllowedValues(value))).toEqual([
      'trainingSchedule.administrativeTrainingIntervalMonths.options.0 value_not_allowed',
      'fireSafety.administrativeTrainingIntervalMonths.options.0 value_not_allowed',
    ]);
  });

  it('flags a duration past the app’s limit, and any duration on a consumable', () => {
    const value = proposal();
    const entry = value.protectiveEquipment[0]!;
    value.protectiveEquipment = [
      { ...entry, durationMonths: 120 },
      { ...entry, durationMonths: 121 },
      { ...entry, durationMonths: 12, allocation: 'consumable' },
      { ...entry, durationMonths: null, allocation: 'consumable' },
    ];

    expect(checkAllowedValues(value)).toEqual([
      { path: 'protectiveEquipment.1.durationMonths', code: 'value_not_allowed' },
      {
        path: 'protectiveEquipment.2.durationMonths',
        code: 'value_not_allowed',
        detail: 'consumable',
      },
    ]);
  });
});

describe('checkDuplicates', () => {
  it('flags a second workplace at the same address, a position and a person twice', () => {
    const value = proposal();
    value.workplaces.push({ ...value.workplaces[0]!, id: 'workplace-3', name: 'Laborator' });
    value.jobPositions.push({ ...value.jobPositions[0]!, id: 'position-3', name: ' BRUTAR ' });
    value.responsiblePersons.push({
      ...value.responsiblePersons[0]!,
      id: 'person-2',
      fullName: 'Maria Ionescu',
    });

    expect(checkDuplicates(value)).toEqual([
      { path: 'workplaces.2', code: 'duplicate', detail: 'workplaces.0' },
      { path: 'jobPositions.2', code: 'duplicate', detail: 'jobPositions.0' },
      { path: 'responsiblePersons.1', code: 'duplicate', detail: 'responsiblePersons.0' },
    ]);
  });

  it('flags workplaces alike in name only when an address is missing', () => {
    const value = proposal();
    const office = value.workplaces[0]!;
    value.workplaces = [
      { ...office, name: 'Punct de lucru nr. 1', addressLine: 'str. Lungă nr. 1' },
      { ...office, id: 'workplace-2', name: 'Punct de lucru nr. 2', addressLine: 'str. Scurtă 7' },
      { ...office, id: 'workplace-3', name: 'Punct de lucru nr. 1', addressLine: null },
    ];

    expect(checkDuplicates(value)).toEqual([
      { path: 'workplaces.2', code: 'duplicate', detail: 'workplaces.0' },
    ]);
  });

  it('does not flag two employees of one name whose CNPs differ', () => {
    const value = proposal();
    const employee = value.employees[0]!;
    value.employees = [
      { ...employee, cnp: '2850315350016' },
      { ...employee, id: 'employee-2', cnp: '2900101350010' },
      { ...employee, id: 'employee-3', cnp: null },
    ];

    expect(checkDuplicates(value)).toEqual([
      { path: 'employees.2', code: 'duplicate', detail: 'employees.0' },
    ]);
  });
});

describe('checkMissing', () => {
  it('flags a missing identity, unless the client exists, and an employee’s missing values', () => {
    const value: Proposal = proposal();
    value.client.cui.options = [];
    value.client.legalName.options = value.client.legalName.options.map((option) => ({
      ...option,
      otherCompanyName: 'ATELIERUL INVENTAT S.R.L.',
    }));
    value.employees[0] = { ...value.employees[0]!, hiredAt: null, firstName: null };

    expect(codes(checkMissing(value))).toEqual([
      'client.legalName missing',
      'client.cui missing',
      'employees.0.firstName missing',
      'employees.0.hiredAt missing',
    ]);
    expect(codes(checkMissing(value, { clientExists: true }))).toEqual([
      'employees.0.firstName missing',
      'employees.0.hiredAt missing',
    ]);
  });

  it('leaves out the legal representative, whom an employee is proposed unticked for', () => {
    const value: Proposal = proposal();
    value.employees.push({
      ...value.employees[0]!,
      id: 'employee-2',
      role: 'legal_representative',
      lastName: 'Vasilescu',
      firstName: 'Andrei',
      jobTitle: 'administrator',
      hiredAt: null,
    });

    expect(codes(checkMissing(value))).toEqual([]);
  });

  it('flags inventory without a duration, unless it is a consumable or proposed unticked', () => {
    const value: Proposal = proposal();
    const entry = value.protectiveEquipment[0]!;
    value.protectiveEquipment = [
      { ...entry, durationMonths: null, allocation: 'personal_inventory' },
      { ...entry, durationMonths: null, allocation: null },
      { ...entry, durationMonths: null, allocation: 'consumable' },
      { ...entry, durationMonths: null, otherCompanyName: 'ATELIERUL INVENTAT S.R.L.' },
    ];

    expect(codes(checkMissing(value))).toEqual([
      'protectiveEquipment.0.durationMonths missing',
      'protectiveEquipment.1.durationMonths missing',
    ]);
  });
});

describe('checkReferences', () => {
  it('flags a reference to a workplace or position the proposal lacks', () => {
    const value = proposal();
    value.protectiveEquipment[0]!.jobPosition = { name: 'Patiser', id: null };
    value.protectiveEquipment[1]!.jobPosition = { name: null, id: null };
    value.responsiblePersons[0]!.workplace = { name: 'Depozit', id: null };

    expect(checkReferences(value)).toEqual([
      { path: 'responsiblePersons.0.workplace', code: 'unknown_reference', detail: 'Depozit' },
      { path: 'protectiveEquipment.0.jobPosition', code: 'unknown_reference', detail: 'Patiser' },
      { path: 'protectiveEquipment.1.jobPosition', code: 'unknown_reference' },
    ]);
  });
});

describe('registrations', () => {
  it('flags a CUI the registry does not know and a name that differs from the registry’s', async () => {
    const value = proposal();
    value.client.cui.options.push({ ...value.client.cui.options[0]!, value: '31415920' });
    const registry = {
      lookup: async (cui: string) => {
        if (cui === '12345674') return { cui, legalName: 'PANIFICAȚIE EXEMPLU SRL' };
        return null;
      },
    };

    const registrations = await lookUpRegistrations(value, registry);

    expect(checkRegistrations(value, registrations)).toEqual([
      { path: 'client.legalName', code: 'legal_name_differs', detail: 'PANIFICAȚIE EXEMPLU SRL' },
      { path: 'client.cui.options.1', code: 'cui_not_registered' },
    ]);
  });

  it('flags a name that differs from the registry’s only in how it writes the legal form', async () => {
    const registered = 'SOCIETATEA PROFESIONALA NOTARIALA STANCIUC';
    for (const written of [
      'S.P.N. / STANCIUC',
      'SPN STANCIUC',
      'SOCIETATE PROFESIONALA NOTARIALA STANCIUC',
    ]) {
      const value = proposal();
      value.client.legalName.options[0]!.value = written;
      const registrations = await lookUpRegistrations(value, {
        lookup: async (cui: string) => ({ cui, legalName: registered }),
      });

      expect(checkRegistrations(value, registrations), written).toEqual([
        { path: 'client.legalName', code: 'legal_name_differs', detail: registered },
      ]);
    }
  });

  it('takes the registry’s name for one written with the old S.C. prefix', async () => {
    const value = proposal();
    value.client.legalName.options[0]!.value = 'S.C. Brutăria Fictivă S.R.L.';
    const registrations = await lookUpRegistrations(value, {
      lookup: async (cui: string) => ({ cui, legalName: 'BRUTARIA FICTIVA SRL' }),
    });

    expect(checkRegistrations(value, registrations)).toEqual([]);
  });

  it('takes the registry’s name as written, whatever its case, diacritics or points', async () => {
    const value = proposal();
    value.client.legalName.options[0]!.value = 'Societatea Profesională Notarială Stănciuc';
    const registrations = await lookUpRegistrations(value, {
      lookup: async (cui: string) => ({
        cui,
        legalName: 'SOCIETATEA PROFESIONALA NOTARIALA STANCIUC',
      }),
    });

    expect(checkRegistrations(value, registrations)).toEqual([]);
  });

  it('leaves a CUI unconfirmed when the registry cannot answer', async () => {
    const registrations = await lookUpRegistrations(proposal(), {
      lookup: () => Promise.reject(new Error('ANAF is down')),
    });

    expect(checkRegistrations(proposal(), registrations)).toEqual([]);
  });
});

describe('withChecks', () => {
  it('records every check’s flags on the proposal', () => {
    const answer = wireAnswer();
    answer.employees[0]!.hiredAt = '';

    const checked = withChecks(fromWire(answer), {
      files,
      registrations: new Map([
        ['12345674', { cui: '12345674', legalName: 'Brutăria Fictivă SRL' }],
      ]),
    });

    expect(checked.flags).toEqual([{ path: 'employees.0.hiredAt', code: 'missing' }]);
  });
});

it('flags the actual alternative outside its permitted range', () => {
  const p = proposal();
  p.workplaces[0]!.alternatives = {
    floorAreaM2: [
      { value: 40, sources: [] },
      { value: 0, sources: [] },
    ],
  };
  p.jobPositions[0]!.alternatives = { trainingIntervalMonths: [{ value: 9, sources: [] }] };
  expect(codes(checkAllowedValues(p))).toEqual([
    'workplaces.0.alternatives.floorAreaM2.1 value_not_allowed',
    'jobPositions.0.alternatives.trainingIntervalMonths.0 value_not_allowed',
  ]);
});
