import {
  emptyRiskSheetAnswers,
  type RiskSheetAnswers,
  sheetRiskLabels,
  workSettingLabels,
} from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import {
  constructionAnswers,
  constructionSheets,
  office,
  officeAnswers,
  officeSheets,
  site,
  workshop,
} from '../tools/risk-factor-sheet-samples';
import { setSamples } from '../tools/set-samples';
import { renderDocument } from './render';
import {
  buildRiskFactorSheet,
  type PrintedRiskFactorSheets,
  type RiskFactorSheetFacts,
} from './risk-factor-sheets';
import { read } from './templates/read';
import { documentText } from './text';

const post = (
  answers: Partial<RiskSheetAnswers> = {},
  facts: Partial<RiskFactorSheetFacts> = {}
): RiskFactorSheetFacts => ({
  position: { id: '00000000-0000-4000-8000-000000000009', name: 'Operator', workZone: 'Hală' },
  answers: { ...officeAnswers, ...answers },
  workplaces: [office],
  workplaceIds: [],
  equipment: [],
  ...facts,
});
const sheet = (
  answers: Partial<RiskSheetAnswers> = {},
  facts: Partial<RiskFactorSheetFacts> = {}
) => buildRiskFactorSheet(post(answers, facts));
const plain = (text: string) => text.replaceAll(' ', ' ').replace(/\s+/g, ' ');
const rendered = (riskFactorSheets: PrintedRiskFactorSheets) =>
  plain(
    documentText(
      renderDocument(read('14_risk_factor_sheets.docx'), {
        ...setSamples[0]!.data,
        riskFactorSheets,
      })
    )
  );

// The model of H.G. 355/2007 annex 3, line by line and in its order. Without ionizing radiation the
// special part is one line, „nu este cazul”.
const modelFields = [
  'Unitatea',
  'adresa',
  'telefon',
  'NUMELE ȘI PRENUMELE LUCRĂTORULUI',
  'CNP',
  'FIȘA',
  'de identificare a factorilor de risc profesional',
  'Denumirea postului și a locului de muncă',
  'Secția/Departamentul',
  'NAVETĂ',
  'Descrierea activității',
  'În echipă: da',
  'Nr. ore/zi',
  'Nr. schimburi de lucru',
  'Schimb de noapte',
  'Pauze organizate da',
  'sau nu',
  'Bandă rulantă',
  'Risc de',
  ...Object.values(sheetRiskLabels),
  'mișcări repetitive',
  'Alte riscuri',
  'Conduce mașina instituției: da',
  'dacă da, ce categorie',
  'Conduce utilaje/vehicule numai intrauzinal',
  'Loc de muncă',
  'în condiții deosebite',
  'în condiții speciale',
  'sector alimentar',
  'port-armă',
  'Operațiuni executate de lucrător în cadrul procesului tehnologic',
  'Descrierea spațiului de lucru',
  'Dimensiuni încăpere',
  'Suprafața de lucru: verticală',
  'orizontală',
  'oblică',
  'Muncă',
  ...Object.values(workSettingLabels),
  'altele',
  'Deplasări pe teren în interesul serviciului: da',
  'dacă da, descriere',
  'Efort fizic: mic',
  'mediu',
  'mare',
  'foarte mare',
  'Poziție preponderent: ortostatică/în picioare',
  'așezat',
  'aplecată',
  'mixtă',
  'poziții forțate, nefiziologice: da',
  'dacă da, ce tip',
  'Gesturi profesionale',
  'Suprasolicitări: vizuale',
  'auditive',
  'suprasolicitări neuropsihosenzoriale',
  'dacă da: mentale',
  'emoționale',
  'altele',
  'Suprasolicitări osteomusculoarticulare: mișcări forțate: da',
  'repetitive: da',
  'dacă da, specificați zona: coloană vertebrală',
  'cervicală: da',
  'toracală: da',
  'lombară: da',
  'membre superioare',
  'umăr: da',
  'cot: da',
  'pumn: da',
  'membre inferioare',
  'șold: da',
  'genunchi: da',
  'gleznă: da',
  'Manipulare manuală a maselor: Dacă da, precizați caracteristicile maselor manipulate',
  'ridicare',
  'coborâre',
  'împingere',
  'tragere',
  'purtare',
  'deplasare',
  'Greutate maximă manipulată manual',
  'Agenți chimici: da',
  'dacă da, precizați',
  'Tipul agentului chimic',
  '< V.L.E.',
  '> V.L.E.',
  'Fp',
  'C',
  'P',
  'Agenți biologici',
  'Grupa',
  'Agenți cancerigeni',
  'Pulberi profesionale: da',
  'dacă da, precizați',
  'Tipul pulberilor',
  '< V.L.E.',
  '> V.L.E.',
  'Zgomot profesional: < V.L.E.',
  '> V.L.E.',
  'zgomote impulsive: da',
  'Vibrații mecanice: < V.L.E.',
  '> V.L.E.',
  'dacă da, specificați zona: coloană vertebrală',
  'membre superioare',
  'acțiune asupra întregului organism',
  'Microclimat',
  'Temperatură aer',
  'variații repetate de temperatură: da',
  'Presiune aer',
  'Umiditate relativă',
  'Radiații: da',
  'Radiații ionizante',
  'dacă da, se va completa partea specială',
  'PARTE SPECIALĂ PENTRU EXPUNEREA PROFESIONALĂ LA RADIAȚII IONIZANTE',
  'Radiații neionizante',
  'tipul',
  'Iluminat: suficient',
  'insuficient',
  'natural',
  'artificial',
  'mixt',
  'Mijloace de protecție colectivă',
  'Mijloace de protecție individuală',
  'Echipament de lucru',
  'Anexe igienico-sanitare: vestiar',
  'chiuvetă',
  'WC',
  'duș',
  'sală de mese',
  'spațiu de recreere',
  'altele',
  'Observații',
  'Data completării',
  'Angajator',
  'Serviciul extern de prevenire și protecție',
];

describe('the printed sheet', () => {
  it("prints every field of the model, in the model's order", () => {
    const text = rendered(officeSheets);
    let at = text.indexOf('Unitatea');
    for (const field of modelFields) {
      const found = text.indexOf(field, at);
      expect(found, `"${field}" after "${text.slice(Math.max(0, at - 30), at)}"`).not.toBe(-1);
      at = found + field.length;
    }
  });

  it.each([
    ['office', officeSheets],
    ['construction', constructionSheets],
  ])('answers every field of the %s post', (_, sheets) => {
    const values = sheets.sheets.flatMap((printed) =>
      Object.entries(printed).flatMap(([key, value]) =>
        Array.isArray(value)
          ? value.flatMap((row) =>
              Object.entries(row)
                // Empty when the post has one workplace: its name would say nothing.
                .filter(([name]) => name !== 'building')
                .map(([name, each]) => [`${key}.${name}`, each])
            )
          : typeof value === 'boolean'
            ? []
            : [[key, value]]
      )
    );
    for (const [key, value] of values) expect(value, key).toMatch(/\S/);
  });

  it('refuses to print a question nobody answered', () => {
    expect(() => sheet({ noise: null })).toThrow('noise');
    expect(() => sheet({ drivesCompanyVehicle: true })).toThrow('licenceCategory');
    expect(() => buildRiskFactorSheet(post({}, { answers: emptyRiskSheetAnswers }))).toThrow();
    expect(() => sheet({}, { workplaces: [] })).toThrow();
    expect(() =>
      sheet({}, { workplaces: [{ ...office, answers: { ...office.answers, lightingKind: null } }] })
    ).toThrow('lighting');
  });
});

describe('the answers as the model prints them', () => {
  it('ticks "mișcări repetitive" from the load answers', () => {
    expect(plain(sheet({ repetitiveMovements: true }).risks)).toMatch(/mișcări repetitive ☒$/);
    expect(plain(sheet({ repetitiveMovements: false, forcedMovements: false }).risks)).toMatch(
      /mișcări repetitive ☐$/
    );
  });

  it.each([
    [['visual'], false],
    [['mental'], true],
    [['emotional'], true],
    [['other'], true],
  ] as const)('reads neuropsychosensory overload from %s', (overloads, ticked) => {
    expect(plain(sheet({ overloads: [...overloads] }).overloads)).toContain(
      `suprasolicitări neuropsihosenzoriale ${ticked ? '☒' : '☐'}`
    );
  });

  it.each([
    ['none', '< V.L.E. ☐ / > V.L.E. ☐ (nu este cazul)'],
    ['not_measured', '< V.L.E. ☐ / > V.L.E. ☐ (nu s-au efectuat determinări)'],
    ['below_limit', '< V.L.E. ☒ / > V.L.E. ☐'],
    ['above_limit', '< V.L.E. ☐ / > V.L.E. ☒'],
  ] as const)('never prints an unmeasured source as below the limit: %s', (exposure, line) => {
    expect(plain(sheet({ noise: exposure, impulsiveNoise: false }).noise)).toBe(line);
    expect(plain(sheet({ vibration: exposure, vibrationZones: ['spine'] }).vibration)).toBe(line);
  });

  it('answers "nu" to impulsive noise when there is no noise to ask about', () => {
    expect(plain(sheet({ noise: 'none', impulsiveNoise: true }).impulsiveNoise)).toBe(
      'da ☐ / nu ☒'
    );
  });

  it('prints a no-answer typed by hand in the words of the model', () => {
    const printed = sheet({
      department: 'n/a',
      otherRisks: '-',
      operations: 'nu se aplică',
      otherWorkSettings: '—',
      carcinogens: 'nu',
      collectiveProtection: 'nu e cazul',
      workClothes: 'Nu',
      remarks: '-',
    });
    expect(printed).toMatchObject({
      department: 'nu este cazul',
      otherRisks: 'nu este cazul',
      operations: 'nu este cazul',
      otherSettings: 'nu este cazul',
      carcinogens: 'nu este cazul',
      collectiveProtection: 'nu este cazul',
      workClothes: 'nu este cazul',
      remarks: 'nu sunt',
    });
  });

  it('says in words that the group of a biological agent is not known', () => {
    const biologicalAgents = [
      { name: 'Clostridium tetani', group: 2 as const },
      { name: 'agenți din apele uzate', group: null },
    ];
    expect(plain(sheet({ biologicalAgents }).biologicalAgents)).toBe(
      'Clostridium tetani, Grupa 2; agenți din apele uzate, Grupa neprecizată'
    );
  });

  it('says in words that agents and dusts were not measured', () => {
    const printed = sheet({
      chemicalAgents: constructionAnswers.chemicalAgents,
      dusts: constructionAnswers.dusts,
      carcinogens: constructionAnswers.carcinogens,
    });
    expect(printed.chemicals).toEqual([
      expect.objectContaining({
        agent: 'ciment, var, adezivi (nu s-au efectuat determinări)',
        below: '☐',
        above: '☐',
      }),
      expect.objectContaining({ below: '☒', above: '☐', skin: '☒' }),
    ]);
    expect(printed.dusts.map(({ below, above }) => below + above)).toEqual(['☐☐', '☐☒']);
  });

  it('leaves the special part of ionizing radiation to be filled in from the dosimetry record', () => {
    expect(sheet()).toMatchObject({ ionizingPart: 'nu este cazul', ionizingExposure: false });
    const printed = sheet({ ionizingRadiation: true });
    expect(printed.ionizingPart).toContain('evidența dozimetrică individuală');
    expect(printed.ionizingExposure).toBe(true);
    expect(plain(printed.radiation)).toBe('da ☒; nu ☐');
  });

  it('prints every rubric of the special part, in the order of the model, only with ionizing radiation', () => {
    const rubrics = [
      'PARTE SPECIALĂ PENTRU EXPUNEREA PROFESIONALĂ LA RADIAȚII IONIZANTE: se completează de mână',
      'Data intrării în mediul cu expunere profesională la radiații ionizante',
      'Clasificare actuală în grupa A ☐ sau B ☐ și condiții de expunere',
      'Aparatură folosită',
      'Proces tehnologic',
      'Operațiuni îndeplinite',
      'Surse folosite: închise ☐; deschise ☐',
      'Tip de expunere: X externă ☐; gamma externă ☐; internă ☐; externă și internă ☐',
      'Măsuri de protecție individuală',
      'Expunere anterioară: perioada',
      'nr. ani',
      'Doză cumulată prin expunere externă (mSv)',
      'Doză cumulată prin expunere internă',
      'Doză totală',
      'Supraexpuneri anterioare',
      '– excepționale: tip de expunere: X externă ☐',
      'data',
      'doză (mSv)',
      'concluzii',
      '– accidentale: tip de expunere: X externă ☐',
      'data',
      'doză (mSv)',
      'concluzii',
      'Radiații neionizante',
    ];
    const text = rendered({
      ...officeSheets,
      sheets: [sheet({ ionizingRadiation: true })],
    });
    let at = text.indexOf('Radiații ionizante');
    for (const rubric of rubrics) {
      const found = text.indexOf(rubric, at);
      expect(found, `"${rubric}" after "${text.slice(Math.max(0, at - 30), at)}"`).not.toBe(-1);
      at = found + rubric.length;
    }
    const without = rendered({ ...officeSheets, sheets: [sheet()] });
    expect(without).toContain('LA RADIAȚII IONIZANTE: nu este cazul');
    expect(without).not.toContain('Doză totală');
  });

  it('names each workplace only when the post has several', () => {
    expect(sheet().buildings).toEqual([
      expect.objectContaining({ building: '', room: 'L 6,5 m, l 4 m, H 2,8 m' }),
    ]);
    expect(
      sheet({}, { workplaces: [office, workshop, site] }).buildings.map(({ building, room }) => [
        building,
        room,
      ])
    ).toEqual([
      [' – Sediu social', 'L 6,5 m, l 4 m, H 2,8 m'],
      [' – Punct de lucru „Atelier”', 'variabile (mai multe încăperi)'],
      [' – Șantier „Ansamblul rezidențial Nord”', 'variabile (pe teren / la beneficiar)'],
    ]);
  });

  it('prints that the room varies over the size it had before', () => {
    const varying = { ...office, answers: { ...office.answers, roomSizeVaries: true } };
    expect(sheet({}, { workplaces: [varying] }).buildings[0]!.room).toBe(
      'variabile (mai multe încăperi)'
    );
  });

  it('prints the equipment of document 6, each item once', () => {
    expect(sheet().individualProtection).toBe('nu este cazul');
    expect(sheet({}, { equipment: ['Mănuși', 'Cască', 'Mănuși '] }).individualProtection).toBe(
      'Mănuși; Cască'
    );
  });

  it('drops an answer the model no longer asks for', () => {
    expect(sheet({ drivesCompanyVehicle: false, licenceCategory: 'B' }).licenceCategory).toBe(
      'nu este cazul'
    );
  });

  it('leaves the worker to the copy that goes to the clinic', () => {
    const printed = sheet();
    for (const line of [printed.workerName, printed.workerCnp, printed.commute]) {
      expect(line).toContain('se completează');
    }
  });
});

describe('the list of art. 38', () => {
  it('names the risks the sheet records, by kind', () => {
    expect(plain(sheet().occupationalRisks)).toBe(
      'Risc de: electrocutare; joasă, medie tensiune; lovire; mișcări repetitive. Alte riscuri: cădere la același nivel prin alunecare sau împiedicare. Solicitări: suprasolicitări vizuale, mentale.'
    );
  });

  const noRisks = {
    risks: [],
    otherRisks: 'Nu este cazul.',
    repetitiveMovements: false,
    overloads: [],
    otherWorkSettings: 'nu este cazul',
  };

  it('says so when a post records none', () => {
    expect(sheet(noRisks).occupationalRisks).toBe('Fără riscuri profesionale consemnate în fișă.');
    expect(
      sheet({ ...noRisks, otherRisks: '-', otherWorkSettings: 'nu', carcinogens: 'nu' })
        .occupationalRisks
    ).toBe('Fără riscuri profesionale consemnate în fișă.');
  });

  it('never says so over a place described in words', () => {
    expect(sheet({ ...noRisks, otherWorkSettings: 'în canale' }).occupationalRisks).toBe(
      'Muncă: în canale.'
    );
  });

  it('names the work that has exams of its own', () => {
    expect(
      sheet({ ...noRisks, nightShift: true, foodSector: true, drivesOnPremisesOnly: true })
        .occupationalRisks
    ).toBe(
      'Muncă: în schimb de noapte; conducerea de utilaje/vehicule intrauzinal; în sectorul alimentar.'
    );
  });
});
