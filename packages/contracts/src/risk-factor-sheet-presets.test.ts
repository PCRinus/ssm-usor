import { describe, expect, it } from 'vitest';

import {
  combineRiskSheetAnswers,
  riskSheetClientQuestions,
  riskSheetLoadPreset,
  riskSheetWorkChanges,
  type RiskSheetWorkExtra,
  riskSheetWorkExtras,
  type RiskSheetWorkKind,
  riskSheetWorkKindAnswers,
  riskSheetWorkKinds,
  riskSheetWorkSources,
} from './risk-factor-sheet-presets';
import {
  emptyRiskSheetAnswers,
  isRiskSheetQuestionAsked,
  notApplicableAnswer,
  type RiskSheetAnswers,
  riskSheetAnswersSchema,
  type RiskSheetQuestion,
  settledRiskSheetAnswers,
  unansweredRiskSheetQuestions,
} from './risk-factor-sheets';

const answersOf = (answers: Partial<RiskSheetAnswers>): RiskSheetAnswers => ({
  ...emptyRiskSheetAnswers,
  ...answers,
});

const combined = (kinds: RiskSheetWorkKind[], extras: RiskSheetWorkExtra[] = []) =>
  answersOf(combineRiskSheetAnswers(riskSheetWorkSources({ kinds, extras })));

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

function* subsets<T>(items: readonly T[]): Generator<T[]> {
  for (let mask = 0; mask < 2 ** items.length; mask++) {
    yield items.filter((_, index) => mask & (2 ** index));
  }
}

describe('each kind of work', () => {
  it.each(riskSheetWorkKinds)('%s leaves only what the client alone knows', (kind) => {
    const answers = riskSheetAnswersSchema.parse(answersOf(riskSheetWorkKindAnswers[kind].answers));
    expect(unansweredRiskSheetQuestions(answers)).toEqual(leftToTheClient[kind]);
    expect(settledRiskSheetAnswers(answers)).toEqual(answers);
  });

  it.each(riskSheetWorkKinds)('%s alone gives its own answers', (kind) => {
    expect(settledRiskSheetAnswers(combined([kind]))).toEqual(
      answersOf(riskSheetWorkKindAnswers[kind].answers)
    );
  });

  it('offers its load answers on their own', () => {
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

describe('combineRiskSheetAnswers', () => {
  it('gives every choice of kinds and extras answers the sheet accepts', () => {
    for (const kinds of subsets(riskSheetWorkKinds)) {
      for (const extras of subsets(riskSheetWorkExtras)) {
        const answers = combined(kinds, extras);
        expect(riskSheetAnswersSchema.safeParse(answers).success, `${kinds} ${extras}`).toBe(true);
        expect(settledRiskSheetAnswers(answers), `${kinds} ${extras}`).toEqual(answers);
      }
    }
  });

  it('combines an office with driving the company car', () => {
    const answers = combined(['office'], ['company_vehicle']);
    expect(answers).toMatchObject({
      drivesCompanyVehicle: true,
      drivesOnPremisesOnly: false,
      operations:
        'lucru la calculator, întocmirea și arhivarea documentelor, comunicare la telefon și în scris, deplasări cu mașina firmei',
      otherRisks: 'cădere la același nivel prin alunecare sau împiedicare, accident de circulație',
      workSettings: ['in_motion', 'on_ground'],
      fieldTrips: true,
      fieldTripsDescription: 'la clienți, la furnizori, între puncte de lucru',
      workClothes: notApplicableAnswer,
    });
    expect(unansweredRiskSheetQuestions(answers)).toEqual([
      'licenceCategory',
      'collectiveProtection',
    ]);
  });

  it('combines an office with selling: the heavier, the joined and the mixed', () => {
    const answers = combined(['office', 'retail']);
    expect(answers).toMatchObject({
      risks: ['electrocution', 'low_medium_voltage', 'impact', 'cut'],
      otherRisks: 'cădere la același nivel prin alunecare sau împiedicare',
      operations:
        'lucru la calculator, întocmirea și arhivarea documentelor, comunicare la telefon și în scris, servirea clienților, încasare, aranjarea și aprovizionarea cu marfă',
      otherWorkSettings: 'în spațiu închis, la birou, în contact cu publicul',
      physicalEffort: 'medium',
      posture: 'mixed',
      professionalGestures:
        'tastare, folosirea mouse-ului, scris, manipularea produselor, folosirea casei de marcat',
      overloads: ['visual', 'mental', 'emotional'],
      bodyZones: ['cervical', 'lumbar', 'shoulder', 'wrist', 'knee', 'ankle'],
      handlingOperations: ['lifting', 'lowering', 'carrying'],
      handledLoads: 'marfă ambalată, cutii',
    });
  });

  it('leaves to the client what one kind leaves to the client, over another kind’s no', () => {
    const answers = combined(['office', 'retail']);
    expect(answers.foodSector).toBeNull();
    expect(answers.workClothes).toBeNull();
    expect(combined(['office', 'construction']).carcinogens).toBeNull();
    expect(combined(['office', 'construction']).nonIonizingRadiation).toBeNull();
  });

  it('keeps a yes that another kind leaves to the client', () => {
    expect(combined(['driver', 'construction']).drivesCompanyVehicle).toBe(true);
  });

  it('leaves a microclimate that differs between kinds to the specialist', () => {
    expect(combined(['office', 'retail']).microclimate).toBe('normal');
    expect(combined(['office', 'construction']).microclimate).toBeNull();
  });

  it('asks a follow-up only of the kinds whose answers open it', () => {
    const answers = combined(['office', 'driver']);
    expect(answers.noise).toBe('not_measured');
    expect(answers.impulsiveNoise).toBe(false);
    expect(answers.vibrationZones).toEqual(['whole_body']);
  });

  it('joins agents of the same name into the heavier', () => {
    expect(
      combineRiskSheetAnswers([
        {
          whole: false,
          answers: {
            dusts: [{ name: 'Praf', exposure: 'below_limit' }],
            chemicalAgents: [
              {
                name: 'acetonă',
                exposure: 'below_limit',
                veryDangerous: false,
                carcinogenic: false,
                absorbedThroughSkin: true,
              },
            ],
          },
        },
        {
          whole: false,
          answers: {
            dusts: [{ name: 'praf', exposure: 'not_measured' }],
            chemicalAgents: [
              {
                name: 'Acetonă',
                exposure: 'above_limit',
                veryDangerous: true,
                carcinogenic: false,
                absorbedThroughSkin: false,
              },
            ],
          },
        },
      ])
    ).toEqual({
      dusts: [{ name: 'Praf', exposure: 'not_measured' }],
      chemicalAgents: [
        {
          name: 'acetonă',
          exposure: 'above_limit',
          veryDangerous: true,
          carcinogenic: false,
          absorbedThroughSkin: true,
        },
      ],
    });
  });

  it('takes another post’s sheet as it is, its gaps included', () => {
    const baker = answersOf({ ...riskSheetWorkKindAnswers.retail.answers, foodSector: true });
    expect(combineRiskSheetAnswers([{ answers: baker, whole: true }])).toEqual(
      Object.fromEntries(
        Object.entries(baker).filter(([question]) =>
          isRiskSheetQuestionAsked(question as RiskSheetQuestion, baker)
        )
      )
    );
  });

  it('leaves a joined text the question cannot hold to the specialist', () => {
    const long = 'a'.repeat(200);
    expect(
      combineRiskSheetAnswers([
        { answers: { otherRisks: long }, whole: false },
        { answers: { otherRisks: `b${long}` }, whole: false },
      ])
    ).toEqual({ otherRisks: null });
  });

  it('prints „nu este cazul” only when every source says so', () => {
    expect(
      combineRiskSheetAnswers([
        { answers: { carcinogens: notApplicableAnswer }, whole: false },
        { answers: { carcinogens: 'Nu este cazul.' }, whole: false },
      ])
    ).toEqual({ carcinogens: notApplicableAnswer });
    expect(combined(['office', 'construction']).otherWorkSettings).toBe(
      'în spațiu închis, la birou'
    );
  });

  it('copies one post’s text as written, its decimal commas and repeats included', () => {
    const guarded = 'covoare de 2,5 m, balustradă de 1,5 m, balustradă de 1,5 m';
    expect(
      combineRiskSheetAnswers([{ answers: { collectiveProtection: guarded }, whole: false }])
    ).toEqual({ collectiveProtection: guarded });
  });

  it('never parts a text at a decimal comma when it joins several', () => {
    expect(
      combineRiskSheetAnswers([
        {
          answers: { collectiveProtection: 'covoare de 2,5 m, balustradă de 1,5 m' },
          whole: false,
        },
        { answers: { collectiveProtection: 'balustradă de 1,5 m, plasă de 3,25 m' }, whole: false },
      ])
    ).toEqual({ collectiveProtection: 'covoare de 2,5 m, balustradă de 1,5 m, plasă de 3,25 m' });
  });

  it('joins in the catalogue’s order, whatever the order of the ticks', () => {
    const ticked = (kinds: RiskSheetWorkKind[], extras: RiskSheetWorkExtra[]) =>
      combineRiskSheetAnswers(riskSheetWorkSources({ kinds, extras }));
    expect(ticked(['retail', 'office'], ['field_work', 'company_vehicle'])).toEqual(
      ticked(['office', 'retail'], ['company_vehicle', 'field_work'])
    );
  });

  it('adds an extra alone to what the post says, and replaces nothing', () => {
    const office = answersOf({
      ...combined(['office']),
      drivesCompanyVehicle: false,
      collectiveProtection: 'covor antiderapant',
    });
    const withCar = combineRiskSheetAnswers(
      riskSheetWorkSources({ extras: ['company_vehicle'] }),
      office
    );
    const { fills, changes } = riskSheetWorkChanges(office, withCar);
    expect(withCar).toMatchObject({
      drivesCompanyVehicle: true,
      licenceCategory: null,
      operations: `${office.operations}, deplasări cu mașina firmei`,
      workSettings: ['in_motion', 'on_ground'],
      fieldTrips: true,
      fieldTripsDescription: 'la clienți, la furnizori, între puncte de lucru',
      collectiveProtection: 'covor antiderapant',
      hoursPerDay: office.hoursPerDay,
    });
    expect(fills).toEqual({
      fieldTripsDescription: 'la clienți, la furnizori, între puncte de lucru',
    });
    expect(changes).toEqual(
      expect.arrayContaining(['drivesCompanyVehicle', 'operations', 'workSettings', 'fieldTrips'])
    );
    expect(changes).not.toContain('collectiveProtection');
    expect(changes).not.toContain('posture');
    const driving = answersOf({ ...office, drivesCompanyVehicle: true, licenceCategory: 'B' });
    expect(
      combineRiskSheetAnswers(riskSheetWorkSources({ extras: ['company_vehicle'] }), driving)
        .licenceCategory
    ).toBe('B');
  });

  it('replaces the post’s answers once a whole source is ticked', () => {
    const office = combined(['office']);
    expect(
      combineRiskSheetAnswers(riskSheetWorkSources({ kinds: ['retail'] }), office).operations
    ).toBe(riskSheetWorkKindAnswers.retail.answers.operations);
  });

  it('answers only what the extras answer when no kind is ticked', () => {
    expect(combineRiskSheetAnswers(riskSheetWorkSources({ extras: ['field_work'] }))).toEqual({
      fieldTrips: true,
      fieldTripsDescription: 'lucrări sau întâlniri la sediul clienților',
    });
  });
});

describe('riskSheetWorkChanges', () => {
  const office = combined(['office']);

  it('fills a post with nothing answered', () => {
    const { fills, changes } = riskSheetWorkChanges(
      emptyRiskSheetAnswers,
      combineRiskSheetAnswers(riskSheetWorkSources({ kinds: ['office'] }))
    );
    expect(changes).toEqual([]);
    expect(answersOf(fills)).toEqual(settledRiskSheetAnswers(office));
  });

  it('asks before changing what an office answers otherwise for a shop', () => {
    const { changes } = riskSheetWorkChanges(
      office,
      combineRiskSheetAnswers(riskSheetWorkSources({ kinds: ['office', 'retail'] }))
    );
    expect(changes).toEqual([
      'risks',
      'foodSector',
      'operations',
      'otherWorkSettings',
      'physicalEffort',
      'posture',
      'professionalGestures',
      'overloads',
      'bodyZones',
      'handlingOperations',
      'workClothes',
    ]);
  });

  it('never clears what only the client answers', () => {
    expect(riskSheetClientQuestions).toEqual([
      'licenceCategory',
      'heaviestLoadKg',
      'nonIonizingRadiationKind',
      'collectiveProtection',
      'remarks',
    ]);
    const answered = answersOf({ ...office, collectiveProtection: 'covor antiderapant' });
    const { fills, changes } = riskSheetWorkChanges(
      answered,
      combineRiskSheetAnswers(riskSheetWorkSources({ kinds: ['office'] }))
    );
    expect(fills).toEqual({});
    expect(changes).toEqual([]);
  });

  it('sees the same answer in another order or case', () => {
    const { changes } = riskSheetWorkChanges(
      answersOf({ ...office, bodyZones: ['wrist', 'cervical', 'shoulder'], operations: 'X' }),
      { bodyZones: ['cervical', 'shoulder', 'wrist'], operations: 'x' }
    );
    expect(changes).toEqual([]);
  });
});
