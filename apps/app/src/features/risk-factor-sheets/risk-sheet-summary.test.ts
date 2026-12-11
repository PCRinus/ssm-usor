import {
  emptyRiskSheetAnswers,
  notApplicableAnswer,
  type RiskSheetAnswers,
  type RiskSheetSuggestion,
  unansweredRiskSheetQuestions,
} from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { workplaceRecord } from '@/test/records';

import { draftOf, requestOf } from './risk-sheet-form';
import { riskSheetMissingNote } from './risk-sheet-state';
import {
  riskSheetAnswerText,
  riskSheetGroupSummary,
  suggestionBasisText,
  suggestionText,
  workplaceSheetSummary,
} from './risk-sheet-summary';

const sellerAnswers: RiskSheetAnswers = {
  ...emptyRiskSheetAnswers,
  department: notApplicableAnswer,
  teamWork: true,
  hoursPerDay: 8,
  shifts: 1,
  nightShift: false,
  organizedBreaks: true,
  conveyorBelt: false,
  risks: ['electrocution', 'low_medium_voltage', 'impact', 'cut'],
  otherRisks: 'cădere la același nivel prin alunecare sau împiedicare',
  drivesCompanyVehicle: false,
  drivesOnPremisesOnly: false,
  workConditions: 'normal',
  foodSector: true,
  carriesWeapon: false,
  operations: 'servirea clienților, încasare, aranjarea și aprovizionarea cu marfă',
  workSurfaces: ['horizontal'],
  workSettings: ['on_ground'],
  otherWorkSettings: 'în spațiu închis, în contact cu publicul',
  fieldTrips: false,
  physicalEffort: 'medium',
  posture: 'standing',
  forcedPostures: false,
  professionalGestures: 'manipularea produselor, folosirea casei de marcat',
  overloads: ['emotional'],
  forcedMovements: false,
  repetitiveMovements: true,
  bodyZones: ['lumbar', 'knee', 'ankle'],
  handlingOperations: ['lifting', 'lowering', 'carrying'],
  handledLoads: 'marfă ambalată, cutii',
  heaviestLoadKg: 10,
  chemicalAgents: [],
  biologicalAgents: [],
  carcinogens: notApplicableAnswer,
  dusts: [],
  noise: 'none',
  vibration: 'none',
  microclimate: 'normal',
  temperatureVariations: false,
  raisedPressure: false,
  ionizingRadiation: false,
  nonIonizingRadiation: false,
  collectiveProtection: 'covor antiderapant în spatele tejghelei',
  workClothes: 'șorț și bonetă',
};

describe("a post's sheet in lines", () => {
  it('reads a complete sheet group by group, with what it answers no beneath', () => {
    expect(unansweredRiskSheetQuestions(sellerAnswers)).toEqual([]);
    expect(riskSheetGroupSummary('organization', sellerAnswers)).toEqual({
      said: 'Lucru în echipă; 8 ore pe zi; un schimb; pauze organizate',
      no: ['schimb de noapte', 'bandă rulantă', 'secție sau departament'],
      missing: [],
    });
    expect(riskSheetGroupSummary('risks', sellerAnswers).said).toBe(
      'Electrocutare, joasă sau medie tensiune, lovire, tăiere; cădere la același nivel prin alunecare sau împiedicare'
    );
    expect(riskSheetGroupSummary('conditions', sellerAnswers)).toEqual({
      said: 'Servirea clienților, încasare, aranjarea și aprovizionarea cu marfă; condiții normale; sectorul alimentar',
      no: ['conduce mașina firmei', 'conduce utilaje în incintă', 'port-armă'],
      missing: [],
    });
    expect(riskSheetGroupSummary('space', sellerAnswers)).toEqual({
      said: 'Suprafață orizontală; pe sol; în spațiu închis, în contact cu publicul',
      no: ['deplasări pe teren'],
      missing: [],
    });
    expect(riskSheetGroupSummary('load', sellerAnswers)).toEqual({
      said: 'Efort mediu; poziție ortostatică/în picioare; ridicare, coborâre și purtare de marfă ambalată, cutii, cel mult 10 kg; mișcări repetitive (lombară, genunchi, gleznă); suprasolicitări emoționale; manipularea produselor, folosirea casei de marcat',
      no: ['poziții forțate', 'mișcări forțate'],
      missing: [],
    });
    expect(riskSheetGroupSummary('exposures', sellerAnswers)).toEqual({
      said: 'Microclimat normal (spațiu închis, încălzit și ventilat)',
      no: [
        'agenți chimici',
        'pulberi',
        'agenți biologici',
        'noxe cancerigene',
        'zgomot',
        'vibrații',
        'variații repetate de temperatură',
        'presiune crescută',
        'radiații',
      ],
      missing: [],
    });
    expect(riskSheetGroupSummary('protection', sellerAnswers).said).toBe(
      'Covor antiderapant în spatele tejghelei; echipament de lucru: șorț și bonetă'
    );
  });

  it('reads a no-answer typed by hand as a no', () => {
    const typed = { ...sellerAnswers, carcinogens: 'nu', otherRisks: '-' };
    expect(riskSheetGroupSummary('exposures', typed).no).toContain('noxe cancerigene');
    expect(riskSheetGroupSummary('risks', typed)).toMatchObject({
      said: 'Electrocutare, joasă sau medie tensiune, lovire, tăiere',
      no: expect.arrayContaining(['alte riscuri']),
    });
  });

  it('names what is still for the client after „De completat”', () => {
    const answers = {
      ...sellerAnswers,
      foodSector: null,
      heaviestLoadKg: null,
      collectiveProtection: null,
      workClothes: null,
    };
    expect(riskSheetGroupSummary('conditions', answers).missing).toEqual([
      'lucrează în sectorul alimentar',
    ]);
    expect(riskSheetGroupSummary('load', answers)).toMatchObject({
      said: expect.stringContaining('purtare de marfă ambalată, cutii;'),
      missing: ['greutatea maximă manipulată'],
    });
    expect(riskSheetGroupSummary('protection', answers)).toEqual({
      said: '',
      no: [],
      missing: ['protecție colectivă', 'echipament de lucru'],
    });
  });

  it('does not ask a follow-up its question does not open', () => {
    const answers = { ...sellerAnswers, forcedPostures: true };
    expect(riskSheetGroupSummary('load', answers).missing).toEqual(['ce poziții forțate']);
    expect(riskSheetGroupSummary('load', sellerAnswers).missing).toEqual([]);
  });

  it('describes the workplace the sheet prints, and asks no room of a mobile site', () => {
    const shop = workplaceRecord({
      sanitaryFacilities: ['changing_room', 'washbasin', 'toilet'],
      sufficientLighting: true,
      lightingKind: 'mixed',
      roomSizeVaries: false,
      roomLengthM: 9,
      roomWidthM: 6,
      roomHeightM: 3,
    });
    expect(workplaceSheetSummary(shop, { mobile: false })).toEqual({
      said: '9 × 6 × 3 m; iluminat suficient, mixt; vestiar, chiuvetă, WC',
      no: [],
      missing: [],
    });
    const site = workplaceRecord({ sanitaryFacilities: [] });
    expect(workplaceSheetSummary(site, { mobile: true })).toEqual({
      said: 'Dimensiuni variabile (pe teren / la beneficiar)',
      no: ['anexe igienico-sanitare'],
      missing: ['iluminatul'],
    });
    expect(workplaceSheetSummary(workplaceRecord(), { mobile: false }).missing).toEqual([
      'anexele igienico-sanitare',
      'iluminatul',
      'dimensiunile încăperii',
    ]);
  });

  it('writes one answer as the list of changes shows it', () => {
    expect(riskSheetAnswerText('handlingOperations', [])).toBe(notApplicableAnswer);
    expect(riskSheetAnswerText('handlingOperations', ['lifting', 'carrying'])).toBe(
      'ridicare, purtare'
    );
    expect(riskSheetAnswerText('hoursPerDay', 7.5)).toBe('7,5 ore');
    expect(riskSheetAnswerText('heaviestLoadKg', 25)).toBe('25 kg');
    expect(riskSheetAnswerText('posture', 'sitting')).toBe('așezat');
    expect(riskSheetAnswerText('foodSector', false)).toBe('nu');
    expect(riskSheetAnswerText('foodSector', null)).toBe('fără răspuns');
  });
});

describe('a suggestion in words', () => {
  const burn: RiskSheetSuggestion = {
    id: '0123456789abcdef',
    question: 'risks',
    basis: 'risk_factors',
    answers: { risks: ['electrocution', 'burn'] },
    evidence: ['Contact cu suprafețe fierbinți: tăvi, vitrină caldă'],
  };

  it('says what it adds to what is saved, and where it was read', () => {
    expect(suggestionText(burn, { ...sellerAnswers, risks: ['electrocution'] })).toBe(
      'risc de ardere'
    );
    expect(suggestionBasisText(burn)).toBe(
      'Din fișa de evaluare a riscurilor: „Contact cu suprafețe fierbinți: tăvi, vitrină caldă”.'
    );
    const alcohol: RiskSheetSuggestion = {
      id: '0123456789abcdee',
      question: 'chemicalAgents',
      basis: 'fire_substances',
      answers: {
        chemicalAgents: [
          {
            name: 'alcool sanitar',
            exposure: 'not_measured',
            veryDangerous: false,
            carcinogenic: false,
            absorbedThroughSkin: false,
          },
        ],
      },
      evidence: ['Alcool sanitar 70%, 5 l'],
    };
    expect(suggestionText(alcohol, sellerAnswers)).toBe('agent chimic, alcool sanitar');
    expect(suggestionBasisText(alcohol)).toBe(
      'Din substanțele periculoase ale clientului: „Alcool sanitar 70%, 5 l”. Se folosește și pe acest post?'
    );
  });
});

describe('what a dialog saves', () => {
  it('sends only the questions changed in it', () => {
    expect(requestOf(sellerAnswers, { teamWork: true, nightShift: true })).toEqual({
      body: { nightShift: true },
      errors: {},
    });
  });

  it('saves a corrected diacritic, which the comparison of answers would call the same', () => {
    const saved = { ...sellerAnswers, workClothes: 'sort si boneta' };
    expect(requestOf(saved, { workClothes: 'șorț și bonetă' }).body).toEqual({
      workClothes: 'șorț și bonetă',
    });
  });

  it('keeps „nothing” apart from „not answered”', () => {
    expect(requestOf(sellerAnswers, { overloads: [] }).body).toEqual({ overloads: [] });
    expect(requestOf(sellerAnswers, { overloads: null }).body).toEqual({ overloads: null });
    expect(requestOf(sellerAnswers, { workClothes: '  ' }).body).toEqual({ workClothes: null });
  });

  it('saves an agent row left without a name as no answer, never as „nu este cazul”', () => {
    const row = {
      name: '  ',
      exposure: 'not_measured',
      veryDangerous: false,
      carcinogenic: false,
      absorbedThroughSkin: false,
    } as const;
    expect(requestOf(sellerAnswers, { chemicalAgents: [row] }).body).toEqual({
      chemicalAgents: null,
    });
  });

  it('reads a number typed with a comma, and refuses one the sheet cannot print', () => {
    const saved = draftOf(sellerAnswers);
    expect(saved.hoursPerDay).toBe('8');
    expect(requestOf(sellerAnswers, { hoursPerDay: '7,5' }).body).toEqual({ hoursPerDay: 7.5 });
    expect(requestOf(sellerAnswers, { hoursPerDay: '7,3' }).errors).toEqual({
      hoursPerDay: 'Scrie un număr de la 0,5 la 24, din jumătate în jumătate.',
    });
    expect(requestOf(sellerAnswers, { heaviestLoadKg: 'zece' }).errors).toHaveProperty(
      'heaviestLoadKg'
    );
  });

  it('lets a follow-up its question no longer asks stand in the way of nothing', () => {
    expect(requestOf(sellerAnswers, { handlingOperations: [], heaviestLoadKg: 'abc' })).toEqual({
      body: { handlingOperations: [] },
      errors: {},
    });
  });
});

describe("a post's state in the list", () => {
  const all = unansweredRiskSheetQuestions(emptyRiskSheetAnswers).length;
  const note = (riskSheetUnansweredCount: number, riskSheetStarted = true) =>
    riskSheetMissingNote({ riskSheetUnansweredCount, riskSheetStarted });

  it('counts the missing answers only of a sheet already started', () => {
    expect(note(all, false)).toBeNull();
    expect(note(4)).toBe('4 răspunsuri lipsă');
    expect(note(1)).toBe('1 răspuns lipsă');
    expect(note(0)).toBeNull();
  });

  it('counts a sheet started by an answer that only opened a follow-up', () => {
    expect(note(all)).toBe(`${all} de răspunsuri lipsă`);
  });
});
