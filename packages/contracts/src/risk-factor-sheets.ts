import { z } from 'zod';

import { foldText } from './fold-text';
import { somethingSent } from './partial-update';

// The answers behind the risk-factor sheet of H.G. 355/2007 annex 3 (ADR 048).

/** What a written answer holds when the model's line does not apply to the post. */
export const notApplicableAnswer = 'nu este cazul';

/** Also true when typed by hand, as in "Nu este cazul." */
export const isNotApplicableAnswer = (answer: string) =>
  foldText(answer) === foldText(notApplicableAnswer);

// Typed by hand in place of „nu este cazul”, and meaning the same.
const noAnswerTexts = new Set(['', 'nu', 'nu e cazul', 'n a', 'nu se aplica']);

/** „nu este cazul”, or a text typed to say the same: „nu”, „-”, „nu se aplică”, „n/a”. */
export const isNoAnswerText = (answer: string) =>
  isNotApplicableAnswer(answer) || noAnswerTexts.has(foldText(answer));

/**
 * The boxes under "Risc de", in the model's order. Its nineteenth, "mișcări repetitive", prints
 * from `repetitiveMovements`, so the sheet cannot contradict itself.
 */
export const sheetRisks = [
  'infection',
  'electrocution',
  'high_voltage',
  'low_medium_voltage',
  'drowning',
  'asphyxiation',
  'entrapment',
  'repeated_microtrauma',
  'impact',
  'bite',
  'scratch',
  'crushing',
  'cut',
  'puncture',
  'shooting',
  'burn',
  'scald',
  'frostbite',
] as const;

export const sheetRiskSchema = z.enum(sheetRisks);
export type SheetRisk = z.infer<typeof sheetRiskSchema>;

export const sheetRiskLabels: Record<SheetRisk, string> = {
  infection: 'infectare',
  electrocution: 'electrocutare',
  high_voltage: 'înaltă tensiune',
  low_medium_voltage: 'joasă, medie tensiune',
  drowning: 'înecare',
  asphyxiation: 'asfixiere',
  entrapment: 'blocare',
  repeated_microtrauma: 'microtraumatisme repetate',
  impact: 'lovire',
  bite: 'mușcătură',
  scratch: 'zgâriere',
  crushing: 'strivire',
  cut: 'tăiere',
  puncture: 'înțepare',
  shooting: 'împușcare',
  burn: 'ardere',
  scald: 'opărire',
  frostbite: 'degerare',
};

/** The pension law's classes: `particular` is "condiții deosebite", `special` is "speciale". */
export const workConditions = ['normal', 'particular', 'special'] as const;
export const workConditionsSchema = z.enum(workConditions);
export type WorkConditions = z.infer<typeof workConditionsSchema>;

export const workConditionsLabels: Record<WorkConditions, string> = {
  normal: 'condiții normale',
  particular: 'condiții deosebite',
  special: 'condiții speciale',
};

export const workSurfaces = ['vertical', 'horizontal', 'oblique'] as const;
export const workSurfaceSchema = z.enum(workSurfaces);
export type WorkSurface = z.infer<typeof workSurfaceSchema>;

export const workSurfaceLabels: Record<WorkSurface, string> = {
  vertical: 'verticală',
  horizontal: 'orizontală',
  oblique: 'oblică',
};

export const workSettings = [
  'isolation',
  'at_height',
  'at_altitude',
  'in_motion',
  'on_ground',
  'in_air',
  'on_water',
  'underwater',
  'niche',
  'sealed_cabin',
  'open_air',
] as const;
export const workSettingSchema = z.enum(workSettings);
export type WorkSetting = z.infer<typeof workSettingSchema>;

export const workSettingLabels: Record<WorkSetting, string> = {
  isolation: 'în condiții de izolare',
  at_height: 'la înălțime',
  at_altitude: 'la altitudine',
  in_motion: 'în mișcare',
  on_ground: 'pe sol',
  in_air: 'în aer',
  on_water: 'pe apă',
  underwater: 'sub apă',
  niche: 'nișă',
  sealed_cabin: 'cabină etanșă',
  open_air: 'aer liber',
};

export const physicalEfforts = ['low', 'medium', 'high', 'very_high'] as const;
export const physicalEffortSchema = z.enum(physicalEfforts);
export type PhysicalEffort = z.infer<typeof physicalEffortSchema>;

export const physicalEffortLabels: Record<PhysicalEffort, string> = {
  low: 'mic',
  medium: 'mediu',
  high: 'mare',
  very_high: 'foarte mare',
};

export const workPostures = ['standing', 'sitting', 'bent', 'mixed'] as const;
export const workPostureSchema = z.enum(workPostures);
export type WorkPosture = z.infer<typeof workPostureSchema>;

export const workPostureLabels: Record<WorkPosture, string> = {
  standing: 'ortostatică/în picioare',
  sitting: 'așezat',
  bent: 'aplecată',
  mixed: 'mixtă',
};

/** The last three make up the model's "suprasolicitări neuropsihosenzoriale". */
export const workOverloads = ['visual', 'auditory', 'mental', 'emotional', 'other'] as const;
export const workOverloadSchema = z.enum(workOverloads);
export type WorkOverload = z.infer<typeof workOverloadSchema>;

export const workOverloadLabels: Record<WorkOverload, string> = {
  visual: 'vizuale',
  auditory: 'auditive',
  mental: 'mentale',
  emotional: 'emoționale',
  other: 'altele',
};

export const bodyZones = [
  'cervical',
  'thoracic',
  'lumbar',
  'shoulder',
  'elbow',
  'wrist',
  'hip',
  'knee',
  'ankle',
] as const;
export const bodyZoneSchema = z.enum(bodyZones);
export type BodyZone = z.infer<typeof bodyZoneSchema>;

export const bodyZoneLabels: Record<BodyZone, string> = {
  cervical: 'cervicală',
  thoracic: 'toracală',
  lumbar: 'lombară',
  shoulder: 'umăr',
  elbow: 'cot',
  wrist: 'pumn',
  hip: 'șold',
  knee: 'genunchi',
  ankle: 'gleznă',
};

export const bodyZoneGroups = [
  { label: 'coloană vertebrală', zones: ['cervical', 'thoracic', 'lumbar'] },
  { label: 'membre superioare', zones: ['shoulder', 'elbow', 'wrist'] },
  { label: 'membre inferioare', zones: ['hip', 'knee', 'ankle'] },
] as const satisfies readonly { label: string; zones: readonly BodyZone[] }[];

export const handlingOperations = [
  'lifting',
  'lowering',
  'pushing',
  'pulling',
  'carrying',
  'moving',
] as const;
export const handlingOperationSchema = z.enum(handlingOperations);
export type HandlingOperation = z.infer<typeof handlingOperationSchema>;

export const handlingOperationLabels: Record<HandlingOperation, string> = {
  lifting: 'ridicare',
  lowering: 'coborâre',
  pushing: 'împingere',
  pulling: 'tragere',
  carrying: 'purtare',
  moving: 'deplasare',
};

// `not_measured` is never printed as below the limit: only a measurement report can say that.
export const exposureLevels = ['not_measured', 'below_limit', 'above_limit'] as const;
export const exposureLevelSchema = z.enum(exposureLevels);
export type ExposureLevel = z.infer<typeof exposureLevelSchema>;

export const exposureLevelLabels: Record<ExposureLevel, string> = {
  not_measured: 'nu s-au efectuat determinări',
  below_limit: 'sub V.L.E.',
  above_limit: 'peste V.L.E.',
};

export const sourceExposures = ['none', ...exposureLevels] as const;
export const sourceExposureSchema = z.enum(sourceExposures);
export type SourceExposure = z.infer<typeof sourceExposureSchema>;

export const sourceExposureLabels: Record<SourceExposure, string> = {
  none: notApplicableAnswer,
  ...exposureLevelLabels,
};

export const vibrationZones = ['spine', 'upper_limbs', 'whole_body'] as const;
export const vibrationZoneSchema = z.enum(vibrationZones);
export type VibrationZone = z.infer<typeof vibrationZoneSchema>;

export const vibrationZoneLabels: Record<VibrationZone, string> = {
  spine: 'coloană vertebrală',
  upper_limbs: 'membre superioare',
  whole_body: 'acțiune asupra întregului organism',
};

export const microclimates = ['normal', 'heat', 'cold', 'outdoors'] as const;
export const microclimateSchema = z.enum(microclimates);
export type Microclimate = z.infer<typeof microclimateSchema>;

export const microclimateLabels: Record<Microclimate, string> = {
  normal: 'normal (spațiu închis, încălzit și ventilat)',
  heat: 'temperaturi ridicate',
  cold: 'temperaturi scăzute',
  outdoors: 'în aer liber, variabil cu anotimpul',
};

export const riskSheetShortTextMaxLength = 300;
export const riskSheetLongTextMaxLength = 2000;

const text = (max: number) => z.string().trim().min(1).max(max);

const choices = <Value extends string>(schema: z.ZodType<Value>, values: readonly Value[]) =>
  z
    .array(schema)
    .max(values.length)
    .refine((chosen) => new Set(chosen).size === chosen.length, {
      message: 'A value is chosen twice.',
    });
const shortText = text(riskSheetShortTextMaxLength);

export const sheetChemicalAgentSchema = z.object({
  name: text(200),
  exposure: exposureLevelSchema,
  veryDangerous: z.boolean(),
  carcinogenic: z.boolean(),
  absorbedThroughSkin: z.boolean(),
});
export type SheetChemicalAgent = z.infer<typeof sheetChemicalAgentSchema>;

export const sheetBiologicalAgentSchema = z.object({
  name: text(200),
  // The groups of H.G. 1092/2006; null for an exposure with no named agent, such as sick people.
  group: z.int().min(1).max(4).nullable(),
});
export type SheetBiologicalAgent = z.infer<typeof sheetBiologicalAgentSchema>;

export const unclassifiedBiologicalGroupLabel = 'neprecizată';

export const sheetDustSchema = z.object({ name: text(200), exposure: exposureLevelSchema });
export type SheetDust = z.infer<typeof sheetDustSchema>;

/**
 * Null is a question nobody answered, which is a gap; `false`, an empty list and
 * `notApplicableAnswer` are answers.
 */
export const riskSheetAnswersSchema = z.object({
  department: shortText.nullable(),
  teamWork: z.boolean().nullable(),
  hoursPerDay: z.number().min(0.5).max(24).multipleOf(0.5).nullable(),
  shifts: z.int().min(1).max(4).nullable(),
  nightShift: z.boolean().nullable(),
  organizedBreaks: z.boolean().nullable(),
  conveyorBelt: z.boolean().nullable(),

  risks: choices(sheetRiskSchema, sheetRisks).nullable(),
  otherRisks: shortText.nullable(),

  drivesCompanyVehicle: z.boolean().nullable(),
  licenceCategory: text(40).nullable(),
  drivesOnPremisesOnly: z.boolean().nullable(),
  workConditions: workConditionsSchema.nullable(),
  foodSector: z.boolean().nullable(),
  carriesWeapon: z.boolean().nullable(),
  operations: text(riskSheetLongTextMaxLength).nullable(),

  workSurfaces: choices(workSurfaceSchema, workSurfaces).min(1).nullable(),
  workSettings: choices(workSettingSchema, workSettings).nullable(),
  otherWorkSettings: shortText.nullable(),
  fieldTrips: z.boolean().nullable(),
  fieldTripsDescription: shortText.nullable(),

  physicalEffort: physicalEffortSchema.nullable(),
  posture: workPostureSchema.nullable(),
  forcedPostures: z.boolean().nullable(),
  forcedPosturesDescription: shortText.nullable(),
  professionalGestures: shortText.nullable(),
  overloads: choices(workOverloadSchema, workOverloads).nullable(),
  forcedMovements: z.boolean().nullable(),
  repetitiveMovements: z.boolean().nullable(),
  bodyZones: choices(bodyZoneSchema, bodyZones).min(1).nullable(),
  handlingOperations: choices(handlingOperationSchema, handlingOperations).nullable(),
  handledLoads: shortText.nullable(),
  heaviestLoadKg: z.number().min(0.5).max(1000).multipleOf(0.5).nullable(),

  chemicalAgents: z.array(sheetChemicalAgentSchema).max(30).nullable(),
  biologicalAgents: z.array(sheetBiologicalAgentSchema).max(20).nullable(),
  carcinogens: shortText.nullable(),
  dusts: z.array(sheetDustSchema).max(20).nullable(),
  noise: sourceExposureSchema.nullable(),
  impulsiveNoise: z.boolean().nullable(),
  vibration: sourceExposureSchema.nullable(),
  vibrationZones: choices(vibrationZoneSchema, vibrationZones).min(1).nullable(),
  microclimate: microclimateSchema.nullable(),
  temperatureVariations: z.boolean().nullable(),
  raisedPressure: z.boolean().nullable(),
  ionizingRadiation: z.boolean().nullable(),
  nonIonizingRadiation: z.boolean().nullable(),
  nonIonizingRadiationKind: shortText.nullable(),

  collectiveProtection: text(riskSheetLongTextMaxLength).nullable(),
  workClothes: shortText.nullable(),
  remarks: text(riskSheetLongTextMaxLength).nullable(),
});

export type RiskSheetAnswers = z.infer<typeof riskSheetAnswersSchema>;
export type RiskSheetQuestion = keyof RiskSheetAnswers;

export const riskSheetQuestions = riskSheetAnswersSchema.keyof().options;

export const riskSheetQuestionSchema = z.enum(riskSheetQuestions);

export const riskSheetSections = {
  organization: [
    'department',
    'teamWork',
    'hoursPerDay',
    'shifts',
    'nightShift',
    'organizedBreaks',
    'conveyorBelt',
  ],
  risks: ['risks', 'otherRisks'],
  conditions: [
    'drivesCompanyVehicle',
    'licenceCategory',
    'drivesOnPremisesOnly',
    'workConditions',
    'foodSector',
    'carriesWeapon',
    'operations',
  ],
  space: [
    'workSurfaces',
    'workSettings',
    'otherWorkSettings',
    'fieldTrips',
    'fieldTripsDescription',
  ],
  load: [
    'physicalEffort',
    'posture',
    'forcedPostures',
    'forcedPosturesDescription',
    'professionalGestures',
    'overloads',
    'forcedMovements',
    'repetitiveMovements',
    'bodyZones',
    'handlingOperations',
    'handledLoads',
    'heaviestLoadKg',
  ],
  exposures: [
    'chemicalAgents',
    'biologicalAgents',
    'carcinogens',
    'dusts',
    'noise',
    'impulsiveNoise',
    'vibration',
    'vibrationZones',
    'microclimate',
    'temperatureVariations',
    'raisedPressure',
    'ionizingRadiation',
    'nonIonizingRadiation',
    'nonIonizingRadiationKind',
  ],
  protection: ['collectiveProtection', 'workClothes', 'remarks'],
} as const satisfies Record<string, readonly RiskSheetQuestion[]>;

export type RiskSheetSection = keyof typeof riskSheetSections;

export const emptyRiskSheetAnswers = Object.fromEntries(
  riskSheetQuestions.map((question) => [question, null])
) as { [Question in RiskSheetQuestion]: null };

const followUps: Partial<Record<RiskSheetQuestion, (answers: RiskSheetAnswers) => boolean>> = {
  licenceCategory: (answers) => answers.drivesCompanyVehicle === true,
  fieldTripsDescription: (answers) => answers.fieldTrips === true,
  forcedPosturesDescription: (answers) => answers.forcedPostures === true,
  bodyZones: (answers) => answers.forcedMovements === true || answers.repetitiveMovements === true,
  handledLoads: (answers) => (answers.handlingOperations ?? []).length > 0,
  heaviestLoadKg: (answers) => (answers.handlingOperations ?? []).length > 0,
  impulsiveNoise: (answers) => answers.noise !== null && answers.noise !== 'none',
  vibrationZones: (answers) => answers.vibration !== null && answers.vibration !== 'none',
  nonIonizingRadiationKind: (answers) => answers.nonIonizingRadiation === true,
};

export function isRiskSheetQuestionAsked(question: RiskSheetQuestion, answers: RiskSheetAnswers) {
  return followUps[question]?.(answers) ?? true;
}

// Named right after „praf de”, a species makes the dust wood dust without the word „lemn”.
const woodSpecies = [
  'brad',
  'molid',
  'pin',
  'larice',
  'zada',
  'duglas',
  'cedru',
  'tuia',
  'fag',
  'stejar',
  'gorun',
  'frasin',
  'nuc',
  'mesteacan',
  'cires',
  'visin',
  'artar',
  'paltin',
  'carpen',
  'plop',
  'tei',
  'ulm',
  'anin',
  'castan',
  'salcie',
  'salcam',
  'tec',
  'mahon',
  'abanos',
  'palisandru',
  'iroko',
  'meranti',
  'abachi',
  'balsa',
  'wenge',
].join('|');
const speciesSuffix = String.raw`(?:ul|ului|i|ilor|e|ei|lor)?`;
const woodDust = new RegExp(
  String.raw`\b(?:lemn|rumegus|talaj|aschi)|\b(?:praf|pulber\w*) de (?:${woodSpecies})${speciesSuffix}\b`
);
// The words after „lemn de”, „praf de” and the like, joined by „și” or „sau”.
const namedSpecies =
  /(?<=\b(?:lemn|praf|pulber|rumegus|talaj|aschi)\w* de )\w+(?: (?:si|sau) \w+)*/g;
const softwood = /^(?:brad|molid|pin|larice|zad|duglas|cedr|tui|rasinoa|conifer)/;
const woodWord = /^(?:lemn|si|sau)/;

// Wood dust counts unless every species it names is a softwood: H.G. 1218/2006 annex 4 nr. 18,
// note 3, puts dust of hardwood mixed with other wood under the hardwood limit, so wood whose
// species is not named counts as well.
function isCarcinogenicWood(text: string) {
  if (!woodDust.test(text)) return false;
  const species = [...text.matchAll(namedSpecies)]
    .flatMap(([words]) => words.split(' '))
    .filter((word) => !woodWord.test(word));
  return species.length === 0 || !species.every((word) => softwood.test(word));
}

// Only crystalline silica is a carcinogen: silicates, silicon carbide, metallic silicon, silica
// fume and amorphous silica are not. A name may list several dusts, so each comma- or
// semicolon-separated item is read alone. In an item a crystalline or free form wins over „amorf”,
// since one item may name both forms; silica named without its form counts, and silicon dioxide
// only once called free or crystalline, since either may be amorphous.
const notCarcinogenic = [
  /\bfum\w* de silic\w*/g,
  /\bcarbur\w* de siliciu\w*(?: cristalin\w*)?/g,
  /\bsiliciu\w*(?: cristalin\w*)? metalic\w*(?: cristalin\w*)?/g,
];
// A „fără” or „non” negates everything after it in the item until a contrast word: „fără azbest
// și cuarț” names neither, „caolin fără azbest dar cu cuarț” names quartz.
const negated = /\b(?:fara|non)\b.*?(?=\b(?:dar|insa|cu|contine|inclusiv)\b|$)/g;
const alwaysCarcinogenic =
  /\b(?:azbest|azbocim|amiant|cristobalit|tridimit|cuart|cvart|silicogen)|\bfibr\w* ceramic\w* refractar/;
const silica = /\bsilic(?:e[ai]?|a)\b/;
const siliconDioxide = /\b(?:sio2|siliciu(?:l|lui)?)\b/;
const crystallineForm = /\b(?:cristalin|liber)|\bl ?c\b/;

function isCarcinogenicItem(item: string) {
  const text = [...notCarcinogenic, negated].reduce(
    (rest, phrase) => rest.replace(phrase, ' '),
    foldText(item).replace(/\bsio 2\b/g, 'sio2')
  );
  if (alwaysCarcinogenic.test(text) || isCarcinogenicWood(text)) return true;
  if (!silica.test(text) && !siliconDioxide.test(text)) return false;
  if (crystallineForm.test(text)) return true;
  if (/\bamorf/.test(text)) return false;
  return silica.test(text);
}

// NFKC first, so the subscript of „SiO₂” reads as a 2.
const isCarcinogenicDust = (name: string) =>
  name.normalize('NFKC').split(/[,;]/).some(isCarcinogenicItem);

const namesCarcinogen = ({ chemicalAgents, dusts }: RiskSheetAnswers) =>
  (chemicalAgents ?? []).some((agent) => agent.carcinogenic) ||
  (dusts ?? []).some((dust) => isCarcinogenicDust(dust.name));

export function settledRiskSheetAnswers(answers: RiskSheetAnswers): RiskSheetAnswers {
  const dropped = riskSheetQuestions.filter(
    (question) => !isRiskSheetQuestionAsked(question, answers)
  );
  return {
    ...answers,
    ...Object.fromEntries(dropped.map((question) => [question, null])),
    // "No carcinogens" cannot stand beside an agent the same sheet marks as one.
    ...(answers.carcinogens !== null &&
      isNoAnswerText(answers.carcinogens) &&
      namesCarcinogen(answers) && { carcinogens: null }),
  };
}

/** Only the remarks may stay empty: art. 8 (5) wants every field of the model filled in. */
export function unansweredRiskSheetQuestions(answers: RiskSheetAnswers): RiskSheetQuestion[] {
  return riskSheetQuestions.filter(
    (question) =>
      question !== 'remarks' &&
      answers[question] === null &&
      isRiskSheetQuestionAsked(question, answers)
  );
}

/** A question left out keeps its answer; null clears it. */
export const updateRiskSheetRequestSchema = riskSheetAnswersSchema
  .partial()
  .refine(somethingSent, { message: 'Send at least one answer.' });

export type UpdateRiskSheetRequest = z.infer<typeof updateRiskSheetRequestSchema>;

export const riskSheetSuggestionBases = [
  'risk_factors',
  'technical_measures',
  'activities',
  'fire_substances',
] as const;

export const riskSheetSuggestionIdSchema = z.string().regex(/^[0-9a-f]{16}$/);

/** One value for one question, so each is accepted or dismissed on its own. */
export const riskSheetSuggestionSchema = z.object({
  /** Follows the question, the value and the wording it was read from, and nothing saved. */
  id: riskSheetSuggestionIdSchema,
  question: riskSheetQuestionSchema,
  basis: z.enum(riskSheetSuggestionBases),
  /**
   * The question's answer once accepted, with what is saved in it now, and a follow-up's where
   * the wording gives it. Accepting by `id` adds to what is saved at that moment.
   */
  answers: riskSheetAnswersSchema.partial(),
  /** The factors, measures or substances it was read from, as the specialist wrote them. */
  evidence: z.array(z.string()),
});

export type RiskSheetSuggestion = z.infer<typeof riskSheetSuggestionSchema>;

export const riskSheetSchema = z.object({
  jobPositionId: z.uuid(),
  answers: riskSheetAnswersSchema,
  unanswered: z.array(riskSheetQuestionSchema),
  // Null while no question was ever answered.
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
});

export type RiskSheet = z.infer<typeof riskSheetSchema>;

export const riskSheetResponseSchema = z.object({
  riskSheet: riskSheetSchema,
  suggestions: z.array(riskSheetSuggestionSchema),
  /** Set aside by the specialist, and offered again only once restored or reworded. */
  dismissedSuggestions: z.array(riskSheetSuggestionSchema),
  /** The workplaces the post's sheet describes, as document 14 prints them, in the client's order. */
  workplaceIds: z.array(z.uuid()),
});

export type RiskSheetResponse = z.infer<typeof riskSheetResponseSchema>;

export const sanitaryFacilities = [
  'changing_room',
  'washbasin',
  'toilet',
  'shower',
  'dining_room',
  'rest_area',
] as const;
export const sanitaryFacilitySchema = z.enum(sanitaryFacilities);
export type SanitaryFacility = z.infer<typeof sanitaryFacilitySchema>;

export const sanitaryFacilityLabels: Record<SanitaryFacility, string> = {
  changing_room: 'vestiar',
  washbasin: 'chiuvetă',
  toilet: 'WC',
  shower: 'duș',
  dining_room: 'sală de mese',
  rest_area: 'spațiu de recreere',
};

export const lightingKinds = ['natural', 'artificial', 'mixed'] as const;
export const lightingKindSchema = z.enum(lightingKinds);
export type LightingKind = z.infer<typeof lightingKindSchema>;

export const lightingKindLabels: Record<LightingKind, string> = {
  natural: 'natural',
  artificial: 'artificial',
  mixed: 'mixt',
};

const roomDimension = z.number().min(0.5).max(1000).multipleOf(0.1);

export const workplaceRiskSheetAnswersSchema = z.object({
  sanitaryFacilities: choices(sanitaryFacilitySchema, sanitaryFacilities).nullable(),
  // Optional: null prints as `notApplicableAnswer` once the facilities are answered.
  otherSanitaryFacilities: shortText.nullable(),
  sufficientLighting: z.boolean().nullable(),
  lightingKind: lightingKindSchema.nullable(),
  /** True when the work is done in several rooms, which have no one size. */
  roomSizeVaries: z.boolean().nullable(),
  roomLengthM: roomDimension.nullable(),
  roomWidthM: roomDimension.nullable(),
  roomHeightM: roomDimension.nullable(),
});

export type WorkplaceRiskSheetAnswers = z.infer<typeof workplaceRiskSheetAnswersSchema>;
export type WorkplaceRiskSheetQuestion = 'sanitaryFacilities' | 'lighting' | 'roomSize';

/** A mobile site is never asked for its room size, which prints as varying. */
export function unansweredWorkplaceRiskSheetQuestions(
  answers: WorkplaceRiskSheetAnswers,
  { mobile }: { mobile: boolean }
): WorkplaceRiskSheetQuestion[] {
  const hasRoomSize =
    mobile ||
    answers.roomSizeVaries === true ||
    (answers.roomLengthM !== null && answers.roomWidthM !== null && answers.roomHeightM !== null);
  return [
    ...(answers.sanitaryFacilities === null ? (['sanitaryFacilities'] as const) : []),
    ...(answers.sufficientLighting === null || answers.lightingKind === null
      ? (['lighting'] as const)
      : []),
    ...(hasRoomSize ? [] : (['roomSize'] as const)),
  ];
}
