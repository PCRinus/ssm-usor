import { describe, expect, it } from 'vitest';

import {
  riskSheetLoadPreset,
  riskSheetPresetKeys,
  riskSheetPresets,
  riskSheetPresetUpdate,
} from './risk-factor-sheet-presets';
import {
  emptyRiskSheetAnswers,
  type RiskSheetAnswers,
  riskSheetAnswersSchema,
  riskSheetQuestions,
  riskSheetSections,
  settledRiskSheetAnswers,
  unansweredRiskSheetQuestions,
  unansweredWorkplaceRiskSheetQuestions,
  updateRiskSheetRequestSchema,
  workplaceRiskSheetAnswersSchema,
} from './risk-factor-sheets';

const answersOf = (answers: Partial<RiskSheetAnswers>): RiskSheetAnswers => ({
  ...emptyRiskSheetAnswers,
  ...answers,
});

const leftToTheClient = {
  office: ['collectiveProtection'],
  retail: ['foodSector', 'heaviestLoadKg', 'collectiveProtection', 'workClothes'],
  warehouse: [
    'drivesOnPremisesOnly',
    'heaviestLoadKg',
    'microclimate',
    'temperatureVariations',
    'collectiveProtection',
    'workClothes',
  ],
  driver: ['licenceCategory', 'collectiveProtection', 'workClothes'],
  cleaning: ['heaviestLoadKg', 'biologicalAgents', 'collectiveProtection', 'workClothes'],
  construction: [
    'drivesCompanyVehicle',
    'drivesOnPremisesOnly',
    'heaviestLoadKg',
    'carcinogens',
    'nonIonizingRadiation',
    'collectiveProtection',
    'workClothes',
  ],
};

describe('riskSheetPresets', () => {
  it.each(riskSheetPresetKeys)('%s leaves only what the client alone knows', (key) => {
    const answers = riskSheetAnswersSchema.parse(answersOf(riskSheetPresets[key].answers));
    expect(unansweredRiskSheetQuestions(answers)).toEqual(leftToTheClient[key]);
    expect(settledRiskSheetAnswers(answers)).toEqual(answers);
  });

  it('leaves no answer of the preset it replaces', () => {
    for (const before of riskSheetPresetKeys) {
      for (const key of riskSheetPresetKeys) {
        const answers = settledRiskSheetAnswers(
          answersOf({ ...riskSheetPresets[before].answers, ...riskSheetPresetUpdate(key) })
        );
        expect(answers).toEqual(answersOf(riskSheetPresets[key].answers));
      }
    }
  });

  it('keeps what no preset answers', () => {
    expect(riskSheetPresetUpdate('office')).not.toHaveProperty('collectiveProtection');
    expect(riskSheetPresetUpdate('office')).not.toHaveProperty('heaviestLoadKg');
  });

  it('offers the load answers on their own', () => {
    expect(Object.keys(riskSheetLoadPreset('office'))).toEqual([
      'physicalEffort',
      'posture',
      'forcedPostures',
      'professionalGestures',
      'overloads',
      'forcedMovements',
      'repetitiveMovements',
      'bodyZones',
      'handlingOperations',
    ]);
  });
});

describe('the questions', () => {
  it('each belong to one section', () => {
    expect(Object.values(riskSheetSections).flat().sort()).toEqual([...riskSheetQuestions].sort());
  });

  it('ask for the heaviest load only when loads are handled', () => {
    expect(unansweredRiskSheetQuestions(answersOf({ handlingOperations: [] }))).not.toContain(
      'heaviestLoadKg'
    );
    expect(unansweredRiskSheetQuestions(answersOf({ handlingOperations: ['lifting'] }))).toContain(
      'heaviestLoadKg'
    );
  });

  it('drop a follow-up answer its question no longer asks for', () => {
    expect(
      settledRiskSheetAnswers(answersOf({ fieldTrips: false, fieldTripsDescription: 'livrări' }))
        .fieldTripsDescription
    ).toBeNull();
  });

  it('ask again about carcinogens when an agent of the sheet is one', () => {
    const exhaust = {
      name: 'gaze de eșapament',
      exposure: 'not_measured' as const,
      veryDangerous: false,
      carcinogenic: true,
      absorbedThroughSkin: false,
    };
    const answers = answersOf({ chemicalAgents: [exhaust], carcinogens: 'nu este cazul' });
    expect(settledRiskSheetAnswers(answers).carcinogens).toBeNull();
    expect(
      settledRiskSheetAnswers({ ...answers, carcinogens: 'Nu este cazul.' }).carcinogens
    ).toBeNull();
    const asbestos = [{ name: 'Azbest', exposure: 'not_measured' as const }];
    expect(
      settledRiskSheetAnswers(answersOf({ dusts: asbestos, carcinogens: 'nu este cazul' }))
        .carcinogens
    ).toBeNull();
    expect(settledRiskSheetAnswers({ ...answers, carcinogens: 'gaze' }).carcinogens).toBe('gaze');
  });

  it.each([
    'Silice cristalină',
    'silice',
    'praf de cuarț',
    'pulberi silicogene',
    'SiO2 liber cristalin',
    'siliciu (SiO2) liber cristalin',
    'dioxid de siliciu liber',
    'dioxid de siliciu cristalin',
    'cristobalit',
    'azbest',
    'SiO2 l.c.',
    'SiO₂ l.c.',
    'SiO₂ liber cristalin',
    'praf de cvarț',
    'silice cristalină (nu amorfă)',
    'silice cristalină și amorfă',
    'SiO2 amorf și SiO2 cristalin',
    'SiO2 lc',
    'SiO2 LC',
    'silică cristalină',
    'silica cristalină',
    'SiO 2 liber cristalin',
    'SiO2 amorf liber',
    'silice amorfă, SiO2 liber',
    'amiant',
    'plăci de azbociment',
    'pulberi non-metalice cu silice cristalină',
    'caolin fără azbest dar cu cuarț 2%',
    'praf de lemn de esență tare',
    'pulberi de lemn din esențe tari',
    'praf de lemn de fag',
    'rumeguș de stejar',
    'praf de cireș și nuc',
    'praf de mesteacăn',
    'praf de lemn de tec',
    'praf de lemn',
    'praf de salcâm',
    'pulberi de lemn dur',
    'lemn tare',
    'praf de lemn de brad și fag',
    'pulbere de fag',
    'talaj',
    'așchii de lemn',
    'pulberi fără azbest care conține cuarț',
    'praf fără azbest însă cu cuarț',
    'fibre ceramice refractare',
  ])('read %s as a carcinogenic dust', (name) => {
    const dusts = [{ name, exposure: 'not_measured' as const }];
    expect(
      settledRiskSheetAnswers(answersOf({ dusts, carcinogens: 'nu este cazul' })).carcinogens
    ).toBeNull();
  });

  it.each([
    'silicați',
    'silicat de calciu',
    'siliciu metalic',
    'dioxid de siliciu',
    'pulbere de silicon',
    'silice amorfă',
    'silicea amorfă',
    'silicei amorfe',
    'silice sintetică amorfă',
    'silice coloidală amorfă',
    'fum de silice',
    'carbură de siliciu',
    'carbură de siliciu cristalină',
    'siliciu metalic cristalin',
    'pulberi fără siliciu liber',
    'pulberi fără dioxid de siliciu liber',
    'fără conținut de silice cristalină',
    'pulberi non-silicogene',
    'fumuri de silice',
    'siliciu cristalin metalic',
    'silice amorfă, zahăr cristalin',
    'silice amorfă; zahăr cristalin',
    'praf de lemn de brad',
    'rumeguș de brad',
    'praf de brad',
    'rumeguș de molid și pin',
    'praf de lemn de rășinoase',
    'pulberi fără lemn de esență tare',
    'fără praf de cuarț',
    'fără pulberi silicogene',
    'fără urme de azbest',
    'fără praf de lemn de fag',
    'fără fibre de azbest',
    'fără azbest și cuarț',
    'coji de nuci',
    'ceai de tei',
    'carton (tec)',
    'fibre de sticlă',
  ])('not read %s as a carcinogenic dust', (name) => {
    const dusts = [{ name, exposure: 'not_measured' as const }];
    expect(
      settledRiskSheetAnswers(answersOf({ dusts, carcinogens: 'nu este cazul' })).carcinogens
    ).toBe('nu este cazul');
  });

  it.each(['Nu', 'Nu se aplică', 'n/a', '-', '—', 'nu e cazul', 'Nu este cazul.'])(
    'clear carcinogens typed as „%s” beside a carcinogenic agent',
    (typed) => {
      const dusts = [{ name: 'praf de cuarț', exposure: 'not_measured' as const }];
      expect(
        settledRiskSheetAnswers(answersOf({ dusts, carcinogens: typed })).carcinogens
      ).toBeNull();
    }
  );

  it('keep carcinogens named beside a carcinogenic agent', () => {
    const dusts = [{ name: 'praf de cuarț', exposure: 'not_measured' as const }];
    expect(settledRiskSheetAnswers(answersOf({ dusts, carcinogens: 'cuarț' })).carcinogens).toBe(
      'cuarț'
    );
  });

  it('never ask for remarks', () => {
    expect(unansweredRiskSheetQuestions(emptyRiskSheetAnswers)).not.toContain('remarks');
  });
});

describe('updateRiskSheetRequestSchema', () => {
  it('keeps what was not sent and clears what was sent as null', () => {
    expect(updateRiskSheetRequestSchema.parse({ teamWork: null })).toEqual({ teamWork: null });
    expect(updateRiskSheetRequestSchema.safeParse({}).success).toBe(false);
  });

  it('refuses a box ticked twice', () => {
    expect(updateRiskSheetRequestSchema.safeParse({ risks: ['cut', 'cut'] }).success).toBe(false);
    expect(updateRiskSheetRequestSchema.safeParse({ bodyZones: ['knee', 'knee'] }).success).toBe(
      false
    );
    expect(updateRiskSheetRequestSchema.safeParse({ risks: ['cut', 'burn'] }).success).toBe(true);
  });
});

describe('unansweredWorkplaceRiskSheetQuestions', () => {
  const nothing = {
    sanitaryFacilities: null,
    otherSanitaryFacilities: null,
    sufficientLighting: null,
    lightingKind: null,
    roomSizeVaries: null,
    roomLengthM: null,
    roomWidthM: null,
    roomHeightM: null,
  };

  it('asks a building for all three, and a mobile site never for its room', () => {
    expect(unansweredWorkplaceRiskSheetQuestions(nothing, { mobile: false })).toEqual([
      'sanitaryFacilities',
      'lighting',
      'roomSize',
    ]);
    expect(unansweredWorkplaceRiskSheetQuestions(nothing, { mobile: true })).toEqual([
      'sanitaryFacilities',
      'lighting',
    ]);
  });

  it('takes a room of three dimensions, or one that varies', () => {
    const room = { ...nothing, roomLengthM: 5.2, roomWidthM: 4, roomHeightM: 2.7 };
    expect(unansweredWorkplaceRiskSheetQuestions(room, { mobile: false })).not.toContain(
      'roomSize'
    );
    expect(
      unansweredWorkplaceRiskSheetQuestions({ ...nothing, roomSizeVaries: true }, { mobile: false })
    ).not.toContain('roomSize');
  });

  it('refuses a facility named twice', () => {
    expect(
      workplaceRiskSheetAnswersSchema.shape.sanitaryFacilities.safeParse(['toilet', 'toilet'])
        .success
    ).toBe(false);
  });
});
