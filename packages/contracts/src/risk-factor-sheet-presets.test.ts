import { describe, expect, it } from 'vitest';

import {
  combineRiskSheetAnswers,
  combineRiskSheetSources,
  riskSheetAnswerWithSuggestion,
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
  riskSheetLongTextMaxLength,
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

  it('keeps what a copied post really says over a kind that leaves it to the client', () => {
    const site = answersOf({
      ...combined(['construction']),
      carcinogens: 'pulbere de silice cristalină',
      workClothes: 'salopetă',
      nonIonizingRadiation: false,
      collectiveProtection: 'nu este cazul',
    });
    const answers = answersOf(
      combineRiskSheetAnswers([
        ...riskSheetWorkSources({ kinds: ['construction'] }),
        { answers: site, whole: true, copied: true },
      ])
    );
    expect(answers.carcinogens).toBe('pulbere de silice cristalină');
    expect(answers.workClothes).toBe('salopetă');
    expect(answers.nonIonizingRadiation).toBeNull();
    expect(answers.collectiveProtection).toBeNull();
  });

  it('keeps a kind’s gap over a copied post that leaves it to the client too', () => {
    const office = answersOf({ ...combined(['office']), collectiveProtection: null });
    const answers = combineRiskSheetAnswers([
      ...riskSheetWorkSources({ kinds: ['construction'] }),
      { answers: office, whole: true, copied: true },
    ]);
    expect(answers.carcinogens).toBeNull();
    expect(answers.workClothes).toBeNull();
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

  it('leaves out a joined text the question cannot hold, and names it', () => {
    const long = 'a'.repeat(200);
    expect(
      combineRiskSheetSources([
        { answers: { otherRisks: long }, whole: false },
        { answers: { otherRisks: `b${long}` }, whole: false },
      ])
    ).toEqual({ answers: {}, tooLong: ['otherRisks'] });
  });

  it('keeps the post’s text when an extra would make it too long, offering no change', () => {
    const post = answersOf({
      ...combined(['office']),
      operations: 'x'.repeat(riskSheetLongTextMaxLength - 5),
    });
    const { answers, tooLong } = combineRiskSheetSources(
      riskSheetWorkSources({ extras: ['company_vehicle'] }),
      post
    );
    expect(tooLong).toEqual(['operations']);
    expect(answers).not.toHaveProperty('operations');
    expect(riskSheetWorkChanges(post, answers).changes).not.toContain('operations');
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
    const { fills, changes, additions } = riskSheetWorkChanges(office, withCar, [
      'company_vehicle',
    ]);
    expect(additions).toEqual(changes.filter((question) => question !== 'fieldTrips'));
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

describe('which changes only add', () => {
  const office = answersOf(combined(['office']));

  it('takes a list or text that keeps all it held, and the yes of an „În plus” item ticked', () => {
    const answers: Partial<RiskSheetAnswers> = {
      drivesCompanyVehicle: true,
      operations: `${office.operations}, deplasări`,
      workSettings: ['in_motion', 'on_ground'],
      physicalEffort: 'medium',
      otherWorkSettings: 'în aer liber',
    };
    const { changes, additions } = riskSheetWorkChanges(office, answers, ['company_vehicle']);
    expect(changes).toEqual([
      'drivesCompanyVehicle',
      'operations',
      'workSettings',
      'otherWorkSettings',
      'physicalEffort',
    ]);
    expect(additions).toEqual(['drivesCompanyVehicle', 'operations', 'workSettings']);
    expect(riskSheetWorkChanges(office, answers).additions).toEqual(['operations', 'workSettings']);
  });

  it('leaves out a „nu”, „nu este cazul” or no exposure that an answer would replace', () => {
    const quiet = answersOf({
      ...office,
      teamWork: false,
      organizedBreaks: false,
      fieldTrips: false,
      carcinogens: notApplicableAnswer,
      collectiveProtection: notApplicableAnswer,
      noise: 'none',
      chemicalAgents: [],
    });
    const { changes, additions } = riskSheetWorkChanges(
      quiet,
      {
        teamWork: true,
        organizedBreaks: true,
        fieldTrips: true,
        carcinogens: 'gaze de eșapament',
        collectiveProtection: 'hotă',
        noise: 'below_limit',
        chemicalAgents: [
          {
            name: 'benzină',
            exposure: 'not_measured',
            veryDangerous: false,
            carcinogenic: false,
            absorbedThroughSkin: false,
          },
        ],
      },
      ['company_vehicle']
    );
    expect(changes).toEqual([
      'teamWork',
      'organizedBreaks',
      'fieldTrips',
      'chemicalAgents',
      'carcinogens',
      'noise',
      'collectiveProtection',
    ]);
    expect(additions).toEqual([]);
  });

  it('leaves out an agent that changes, though its name stays', () => {
    const petrol = {
      name: 'benzină',
      exposure: 'not_measured' as const,
      veryDangerous: false,
      carcinogenic: true,
      absorbedThroughSkin: false,
    };
    const post = answersOf({ ...office, chemicalAgents: [petrol] });
    expect(
      riskSheetWorkChanges(post, {
        chemicalAgents: [{ ...petrol, exposure: 'above_limit' }],
      }).additions
    ).toEqual([]);
  });
});

describe('a text typed as no answer', () => {
  const office = answersOf(combined(['office']));

  it.each(['nu', '-', '—', 'Nu e cazul', 'N/A', 'nu se aplică', 'NU SE APLICA', 'Nu este cazul.'])(
    'leaves unticked a row replacing %s',
    (typed) => {
      const post = answersOf({ ...office, otherRisks: typed });
      const { changes, additions } = riskSheetWorkChanges(post, {
        otherRisks: `${typed}, accident de circulație`,
      });
      expect(changes).toEqual(['otherRisks']);
      expect(additions).toEqual([]);
    }
  );
});

describe('a text typed as no answer, joined', () => {
  it('drops out once another source names something', () => {
    const answers = combineRiskSheetAnswers([
      { answers: { otherRisks: 'nu' }, whole: false },
      { answers: { otherRisks: 'accident de circulație' }, whole: false },
    ]);
    expect(answers.otherRisks).toBe('accident de circulație');
  });
});

describe('carcinogens beside „nu este cazul”', () => {
  const office = answersOf({ ...combined(['office']), carcinogens: notApplicableAnswer });
  const paper = { name: 'praf de hârtie', exposure: 'below_limit' as const };
  const quartz = { name: 'praf de cuarț', exposure: 'not_measured' as const };
  const agent = (name: string, carcinogenic: boolean) => ({
    name,
    exposure: 'not_measured' as const,
    veryDangerous: false,
    carcinogenic,
    absorbedThroughSkin: false,
  });

  it('ties a copied carcinogenic dust to the carcinogens, both unticked', () => {
    const post = answersOf({ ...office, dusts: [paper] });
    const { changes, additions, tied, values } = riskSheetWorkChanges(post, {
      dusts: [paper, quartz],
    });
    expect(tied).toEqual(['dusts']);
    expect(changes).toEqual(['carcinogens', 'dusts']);
    expect(additions).toEqual([]);
    expect(values.carcinogens).toBeNull();
  });

  it('ties a copied carcinogenic agent, keeping the carcinogens the copy names', () => {
    const toner = agent('toner', false);
    const post = answersOf({ ...office, chemicalAgents: [toner] });
    const { changes, tied, values } = riskSheetWorkChanges(post, {
      chemicalAgents: [toner, agent('benzen', true)],
      carcinogens: 'benzen',
    });
    expect(tied).toEqual(['chemicalAgents']);
    expect(changes).toEqual(['chemicalAgents', 'carcinogens']);
    expect(values.carcinogens).toBe('benzen');
  });

  it('turns a carcinogenic dust filling an empty answer into a row tied to the carcinogens', () => {
    const post = answersOf({ ...office, dusts: null });
    const { fills, changes, tied } = riskSheetWorkChanges(post, { dusts: [quartz] });
    expect(fills).toEqual({});
    expect(tied).toEqual(['dusts']);
    expect(changes).toEqual(['carcinogens', 'dusts']);
  });

  it.each(['nu', 'N/A', 'nu se aplică'])(
    'ties a carcinogenic dust to carcinogens typed as %s, which saving would clear too',
    (typed) => {
      const post = answersOf({ ...office, carcinogens: typed, dusts: [paper] });
      const { changes, tied, values } = riskSheetWorkChanges(post, { dusts: [paper, quartz] });
      expect(tied).toEqual(['dusts']);
      expect(changes).toEqual(['carcinogens', 'dusts']);
      expect(values.carcinogens).toBeNull();
    }
  );

  it('ties nothing to a dust that names no carcinogen', () => {
    const post = answersOf({ ...office, dusts: null });
    const { fills, tied } = riskSheetWorkChanges(post, { dusts: [paper] });
    expect(tied).toEqual([]);
    expect(fills).toEqual({ dusts: [paper] });
  });
});

describe('riskSheetAnswerWithSuggestion', () => {
  const agent = (name: string, carcinogenic = false) => ({
    name,
    exposure: 'not_measured' as const,
    veryDangerous: false,
    carcinogenic,
    absorbedThroughSkin: false,
  });
  const petrol = agent('benzină', true);
  const glue = agent('adezivi');

  it.each(['nu', '-', 'n/a', 'nu este cazul'])('replaces a text typed as „%s”', (typed) => {
    expect(
      riskSheetAnswerWithSuggestion('otherRisks', typed, 'cădere de la înălțime', typed)
    ).toEqual({ kind: 'added', value: 'cădere de la înălțime' });
  });

  it('adds only its own entry to an edited list, which keeps every edit', () => {
    const edited = [{ ...petrol, exposure: 'below_limit' as const, carcinogenic: false }];
    expect(
      riskSheetAnswerWithSuggestion('chemicalAgents', edited, [petrol, glue], [petrol])
    ).toEqual({ kind: 'added', value: [...edited, glue] });
  });

  it('adds only its own part to an edited text, a removed part staying removed', () => {
    expect(
      riskSheetAnswerWithSuggestion(
        'otherRisks',
        'lovire',
        'lovire, tăiere, arsuri',
        'lovire, tăiere'
      )
    ).toEqual({ kind: 'added', value: 'lovire, arsuri' });
  });

  it('adds a box to the boxes ticked, a box unticked staying unticked', () => {
    expect(
      riskSheetAnswerWithSuggestion(
        'risks',
        ['burn'],
        ['electrocution', 'burn', 'cut'],
        ['electrocution', 'burn']
      )
    ).toEqual({ kind: 'added', value: ['cut', 'burn'] });
  });

  it('keeps a single value chosen otherwise', () => {
    expect(riskSheetAnswerWithSuggestion('microclimate', 'cold', 'heat', null)).toEqual({
      kind: 'chosen_otherwise',
    });
    expect(riskSheetAnswerWithSuggestion('microclimate', null, 'heat', null)).toEqual({
      kind: 'added',
      value: 'heat',
    });
  });

  it('never clears a text it cannot join, and says how long it may be', () => {
    const typed = 'x'.repeat(280);
    expect(
      riskSheetAnswerWithSuggestion('otherRisks', typed, 'lovire de obiecte în cădere', null)
    ).toEqual({ kind: 'too_long', limit: 300, unit: 'characters' });
  });

  it('never clears a list it cannot add to', () => {
    const full = Array.from({ length: 30 }, (_, index) => agent(`agent ${index}`));
    expect(riskSheetAnswerWithSuggestion('chemicalAgents', full, [glue], [])).toEqual({
      kind: 'too_long',
      limit: 30,
      unit: 'items',
    });
  });
});
