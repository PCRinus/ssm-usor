import { foldText } from './fold-text';
import {
  bodyZones,
  emptyRiskSheetAnswers,
  handlingOperations,
  isNoAnswerText,
  isRiskSheetQuestionAsked,
  notApplicableAnswer,
  physicalEfforts,
  type RiskSheetAnswers,
  riskSheetAnswersSchema,
  riskSheetLongTextMaxLength,
  type RiskSheetQuestion,
  riskSheetQuestions,
  riskSheetSections,
  riskSheetShortTextMaxLength,
  settledRiskSheetAnswers,
  sheetRisks,
  vibrationZones,
  workOverloads,
  workSettings,
  workSurfaces,
} from './risk-factor-sheets';

export const riskSheetWorkKinds = [
  'office',
  'retail',
  'warehouse',
  'driver',
  'cleaning',
  'construction',
] as const;

export type RiskSheetWorkKind = (typeof riskSheetWorkKinds)[number];

interface RiskSheetWorkKindAnswers {
  label: string;
  /** The name of its answers on physical and mental load, offered on their own. */
  loadLabel: string;
  answers: Partial<RiskSheetAnswers>;
}

const usualSchedule = {
  department: notApplicableAnswer,
  hoursPerDay: 8,
  shifts: 1,
  nightShift: false,
  organizedBreaks: true,
  conveyorBelt: false,
} satisfies Partial<RiskSheetAnswers>;

const noUnusualConditions = {
  workConditions: 'normal',
  carriesWeapon: false,
  raisedPressure: false,
  ionizingRadiation: false,
} satisfies Partial<RiskSheetAnswers>;

const slips = 'cădere la același nivel prin alunecare sau împiedicare';

/**
 * A kind of work leaves out what only the client knows (the heaviest load, the licence category,
 * the protection really in place), so those stay gaps instead of guesses on a legal form (ADR 048).
 */
export const riskSheetWorkKindAnswers: Record<RiskSheetWorkKind, RiskSheetWorkKindAnswers> = {
  office: {
    label: 'Birou',
    loadLabel: 'Birou, lucru la calculator',
    answers: {
      ...usualSchedule,
      ...noUnusualConditions,
      nonIonizingRadiation: false,
      teamWork: true,
      risks: ['electrocution', 'low_medium_voltage', 'impact'],
      otherRisks: slips,
      drivesCompanyVehicle: false,
      drivesOnPremisesOnly: false,
      foodSector: false,
      operations:
        'lucru la calculator, întocmirea și arhivarea documentelor, comunicare la telefon și în scris',
      workSurfaces: ['horizontal'],
      workSettings: ['on_ground'],
      otherWorkSettings: 'în spațiu închis, la birou',
      fieldTrips: false,
      physicalEffort: 'low',
      posture: 'sitting',
      forcedPostures: false,
      professionalGestures: 'tastare, folosirea mouse-ului, scris',
      overloads: ['visual', 'mental'],
      forcedMovements: false,
      repetitiveMovements: true,
      bodyZones: ['cervical', 'shoulder', 'wrist'],
      handlingOperations: [],
      chemicalAgents: [],
      biologicalAgents: [],
      carcinogens: notApplicableAnswer,
      dusts: [],
      noise: 'none',
      vibration: 'none',
      microclimate: 'normal',
      temperatureVariations: false,
      workClothes: notApplicableAnswer,
    },
  },
  retail: {
    label: 'Vânzare / servire',
    loadLabel: 'Vânzare / servire, în picioare',
    answers: {
      ...usualSchedule,
      ...noUnusualConditions,
      nonIonizingRadiation: false,
      teamWork: true,
      risks: ['electrocution', 'low_medium_voltage', 'impact', 'cut'],
      otherRisks: slips,
      drivesCompanyVehicle: false,
      drivesOnPremisesOnly: false,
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
      chemicalAgents: [],
      biologicalAgents: [],
      carcinogens: notApplicableAnswer,
      dusts: [],
      noise: 'none',
      vibration: 'none',
      microclimate: 'normal',
      temperatureVariations: false,
    },
  },
  warehouse: {
    label: 'Depozit / manipulare',
    loadLabel: 'Depozit / manipulare',
    answers: {
      ...usualSchedule,
      ...noUnusualConditions,
      nonIonizingRadiation: false,
      teamWork: true,
      risks: ['electrocution', 'low_medium_voltage', 'impact', 'crushing', 'cut'],
      otherRisks: `${slips}, căderea mărfii de pe rafturi`,
      drivesCompanyVehicle: false,
      foodSector: false,
      operations: 'recepția, depozitarea, pregătirea și încărcarea mărfii',
      workSurfaces: ['vertical', 'horizontal'],
      workSettings: ['in_motion', 'on_ground'],
      otherWorkSettings: 'în spațiu închis, în depozit',
      fieldTrips: false,
      physicalEffort: 'high',
      posture: 'mixed',
      forcedPostures: false,
      professionalGestures: 'ridicarea, așezarea și împingerea mărfii',
      overloads: [],
      forcedMovements: true,
      repetitiveMovements: true,
      bodyZones: ['lumbar', 'shoulder', 'knee'],
      handlingOperations: ['lifting', 'lowering', 'pushing', 'pulling', 'carrying', 'moving'],
      handledLoads: 'marfă ambalată, cutii, paleți',
      chemicalAgents: [],
      biologicalAgents: [],
      carcinogens: notApplicableAnswer,
      dusts: [{ name: 'praf de pe ambalaje', exposure: 'not_measured' }],
      noise: 'not_measured',
      impulsiveNoise: false,
      vibration: 'none',
    },
  },
  driver: {
    label: 'Conducător auto',
    loadLabel: 'Conducător auto',
    answers: {
      ...usualSchedule,
      ...noUnusualConditions,
      nonIonizingRadiation: false,
      teamWork: false,
      risks: ['impact', 'crushing'],
      otherRisks: 'accident de circulație, cădere la urcarea și coborârea din vehicul',
      drivesCompanyVehicle: true,
      drivesOnPremisesOnly: false,
      foodSector: false,
      operations:
        'conducerea autovehiculului, verificarea lui înainte de plecare, întocmirea documentelor de transport',
      workSurfaces: ['oblique'],
      workSettings: ['in_motion'],
      otherWorkSettings: 'în cabina autovehiculului',
      fieldTrips: true,
      fieldTripsDescription: 'transport pe drumurile publice',
      physicalEffort: 'low',
      posture: 'sitting',
      forcedPostures: false,
      professionalGestures: 'manevrarea volanului, a pedalelor și a schimbătorului de viteze',
      overloads: ['visual', 'mental'],
      forcedMovements: false,
      repetitiveMovements: true,
      bodyZones: ['cervical', 'lumbar'],
      handlingOperations: [],
      chemicalAgents: [],
      biologicalAgents: [],
      carcinogens: notApplicableAnswer,
      dusts: [],
      noise: 'not_measured',
      impulsiveNoise: false,
      vibration: 'not_measured',
      vibrationZones: ['whole_body'],
      microclimate: 'normal',
      temperatureVariations: true,
    },
  },
  cleaning: {
    label: 'Curățenie / întreținere',
    loadLabel: 'Curățenie / întreținere',
    answers: {
      ...usualSchedule,
      ...noUnusualConditions,
      nonIonizingRadiation: false,
      teamWork: false,
      risks: ['infection', 'electrocution', 'low_medium_voltage', 'impact', 'cut', 'puncture'],
      otherRisks: slips,
      drivesCompanyVehicle: false,
      drivesOnPremisesOnly: false,
      foodSector: false,
      operations: 'curățarea și dezinfectarea încăperilor, colectarea deșeurilor',
      workSurfaces: ['vertical', 'horizontal'],
      workSettings: ['in_motion', 'on_ground'],
      otherWorkSettings: 'în spațiu închis',
      fieldTrips: false,
      physicalEffort: 'medium',
      posture: 'mixed',
      forcedPostures: true,
      forcedPosturesDescription: 'aplecat, cu brațele ridicate',
      professionalGestures: 'măturare, ștergere, spălare',
      overloads: [],
      forcedMovements: false,
      repetitiveMovements: true,
      bodyZones: ['lumbar', 'shoulder', 'knee'],
      handlingOperations: ['lifting', 'pushing', 'carrying'],
      handledLoads: 'găleți cu apă, saci cu deșeuri, aparate de curățat',
      chemicalAgents: [
        {
          name: 'detergenți și dezinfectanți',
          exposure: 'not_measured',
          veryDangerous: false,
          carcinogenic: false,
          absorbedThroughSkin: false,
        },
      ],
      carcinogens: notApplicableAnswer,
      dusts: [{ name: 'praf', exposure: 'not_measured' }],
      noise: 'none',
      vibration: 'none',
      microclimate: 'normal',
      temperatureVariations: false,
    },
  },
  construction: {
    label: 'Construcții / muncă fizică grea',
    loadLabel: 'Muncă fizică grea',
    answers: {
      ...usualSchedule,
      ...noUnusualConditions,
      teamWork: true,
      risks: ['electrocution', 'low_medium_voltage', 'impact', 'crushing', 'cut', 'puncture'],
      otherRisks: `cădere de la înălțime, căderea materialelor, ${slips}`,
      foodSector: false,
      operations:
        'pregătirea și punerea în operă a materialelor de construcții, lucrări de finisaj',
      workSurfaces: ['vertical', 'horizontal', 'oblique'],
      workSettings: ['at_height', 'on_ground', 'open_air'],
      otherWorkSettings: notApplicableAnswer,
      fieldTrips: true,
      fieldTripsDescription: 'lucrări pe șantier sau la beneficiar',
      physicalEffort: 'high',
      posture: 'mixed',
      forcedPostures: true,
      forcedPosturesDescription: 'aplecat, în genunchi, cu brațele ridicate',
      professionalGestures: 'folosirea uneltelor de mână și a uneltelor electrice',
      overloads: [],
      forcedMovements: true,
      repetitiveMovements: true,
      bodyZones: ['cervical', 'thoracic', 'lumbar', 'shoulder', 'knee'],
      handlingOperations: ['lifting', 'lowering', 'pushing', 'pulling', 'carrying', 'moving'],
      handledLoads: 'materiale de construcții, unelte',
      chemicalAgents: [
        {
          name: 'ciment, var, adezivi',
          exposure: 'not_measured',
          veryDangerous: false,
          carcinogenic: false,
          absorbedThroughSkin: false,
        },
      ],
      biologicalAgents: [],
      dusts: [{ name: 'praf de ciment și de materiale de construcții', exposure: 'not_measured' }],
      noise: 'not_measured',
      impulsiveNoise: true,
      vibration: 'not_measured',
      vibrationZones: ['upper_limbs'],
      microclimate: 'outdoors',
      temperatureVariations: true,
    },
  },
};

export const riskSheetWorkExtras = ['company_vehicle', 'field_work'] as const;

export type RiskSheetWorkExtra = (typeof riskSheetWorkExtras)[number];

interface RiskSheetWorkExtraAnswers {
  label: string;
  description: string;
  /** The question the item itself answers yes to, which ticking it is asking for. */
  question: RiskSheetQuestion;
  answers: Partial<RiskSheetAnswers>;
}

export const riskSheetWorkExtraAnswers: Record<RiskSheetWorkExtra, RiskSheetWorkExtraAnswers> = {
  company_vehicle: {
    label: 'Conduce mașina firmei',
    description: 'la clienți, la furnizori, între puncte de lucru',
    question: 'drivesCompanyVehicle',
    answers: {
      drivesCompanyVehicle: true,
      operations: 'deplasări cu mașina firmei',
      otherRisks: 'accident de circulație',
      workSettings: ['in_motion'],
      fieldTrips: true,
      fieldTripsDescription: 'la clienți, la furnizori, între puncte de lucru',
    },
  },
  field_work: {
    label: 'Merge pe teren',
    description: 'lucrări sau întâlniri la sediul clienților',
    question: 'fieldTrips',
    answers: {
      fieldTrips: true,
      fieldTripsDescription: 'lucrări sau întâlniri la sediul clienților',
    },
  },
};

export function riskSheetLoadPreset(kind: RiskSheetWorkKind): Partial<RiskSheetAnswers> {
  const loadQuestions: readonly RiskSheetQuestion[] = riskSheetSections.load;
  return Object.fromEntries(
    Object.entries(riskSheetWorkKindAnswers[kind].answers).filter(([question]) =>
      loadQuestions.includes(question as RiskSheetQuestion)
    )
  );
}

/**
 * One source of a post's answers. A whole source (a kind of work, another post's sheet) speaks for
 * every question, so one it leaves out is for the client. One that is not whole (an „În plus”
 * item) only adds what it answers, and the follow-ups its own answers open.
 */
export interface RiskSheetAnswerSource {
  answers: Partial<RiskSheetAnswers>;
  whole: boolean;
  /** Another post's sheet: what it says, the specialist said of a real post. */
  copied?: boolean;
}

// In the catalogue's order, so the joined texts never depend on the order of the ticks.
export const riskSheetWorkSources = ({
  kinds = [],
  extras = [],
}: {
  kinds?: readonly RiskSheetWorkKind[];
  extras?: readonly RiskSheetWorkExtra[];
}): RiskSheetAnswerSource[] => [
  ...riskSheetWorkKinds
    .filter((kind) => kinds.includes(kind))
    .map((kind) => ({ answers: riskSheetWorkKindAnswers[kind].answers, whole: true })),
  ...riskSheetWorkExtras
    .filter((extra) => extras.includes(extra))
    .map((extra) => ({ answers: riskSheetWorkExtraAnswers[extra].answers, whole: false })),
];

const isFollowUp = (question: RiskSheetQuestion) =>
  !isRiskSheetQuestionAsked(question, emptyRiskSheetAnswers);

const inOrder = <T extends string>(order: readonly T[], values: readonly (readonly T[])[]) => {
  const chosen = new Set(values.flat());
  return order.filter((value) => chosen.has(value));
};

const heaviest = <T extends string>(order: readonly T[], values: readonly T[]) =>
  order[Math.max(...values.map((value) => order.indexOf(value)))]!;

const onlyOne = <T>(values: readonly T[]) => (new Set(values).size === 1 ? values[0]! : null);

// A comma between digits is a decimal one, as in „2,5 m”, and never parts a list.
const listParts = (text: string) =>
  text
    .split(/(?<!\d),|,(?!\d)/)
    .map((part) => part.trim())
    .filter((part) => foldText(part) !== '');

function distinctBy<T>(values: readonly T[], key: (value: T) => string) {
  const kept = new Map<string, T>();
  for (const value of values) if (!kept.has(key(value))) kept.set(key(value), value);
  return [...kept.values()];
}

// What the question cannot hold: the answer it had stays, for the specialist to shorten by hand.
const overflow = Symbol('overflow');
type Overflow = typeof overflow;

const joinedText = (values: readonly string[]) => {
  const said = distinctBy(
    values.filter((value) => !isNoAnswerText(value)),
    foldText
  );
  if (said.length === 0) return notApplicableAnswer;
  return said.length === 1 ? said[0]! : distinctBy(said.flatMap(listParts), foldText).join(', ');
};

const joined =
  (max: number) =>
  (values: readonly string[]): string | Overflow => {
    const text = joinedText(values);
    return text.length <= max ? text : overflow;
  };

// "Not measured" ranks above "below the limit": it is an unknown, never a measured safe level.
const exposureRank = ['below_limit', 'not_measured', 'above_limit'] as const;
const sourceExposureRank = ['none', ...exposureRank] as const;
const effortRank = physicalEfforts;
const conditionsRank = ['normal', 'particular', 'special'] as const;

function mergedByName<T extends { name: string }>(
  max: number,
  merge: (kept: T, next: T) => T
): (values: readonly (readonly T[])[]) => T[] | Overflow {
  return (values) => {
    const byName = new Map<string, T>();
    for (const item of values.flat()) {
      const key = foldText(item.name);
      const kept = byName.get(key);
      byName.set(key, kept ? merge(kept, item) : item);
    }
    return byName.size <= max ? [...byName.values()] : overflow;
  };
}

type Combiners = {
  [Question in RiskSheetQuestion]: (
    values: readonly NonNullable<RiskSheetAnswers[Question]>[]
  ) => RiskSheetAnswers[Question] | Overflow;
};

const anyYes = (values: readonly boolean[]) => values.includes(true);
const largest = (values: readonly number[]) => Math.max(...values);
const shortJoin = joined(riskSheetShortTextMaxLength);
const longJoin = joined(riskSheetLongTextMaxLength);

const combiners: Combiners = {
  department: shortJoin,
  teamWork: anyYes,
  hoursPerDay: largest,
  shifts: largest,
  nightShift: anyYes,
  organizedBreaks: anyYes,
  conveyorBelt: anyYes,
  risks: (values) => inOrder(sheetRisks, values),
  otherRisks: shortJoin,
  drivesCompanyVehicle: anyYes,
  licenceCategory: joined(40),
  drivesOnPremisesOnly: anyYes,
  workConditions: (values) => heaviest(conditionsRank, values),
  foodSector: anyYes,
  carriesWeapon: anyYes,
  operations: longJoin,
  workSurfaces: (values) => inOrder(workSurfaces, values),
  workSettings: (values) => inOrder(workSettings, values),
  otherWorkSettings: shortJoin,
  fieldTrips: anyYes,
  fieldTripsDescription: shortJoin,
  physicalEffort: (values) => heaviest(effortRank, values),
  // Seated work beside work on one's feet is the model's „mixtă”.
  posture: (values) => onlyOne(values) ?? 'mixed',
  forcedPostures: anyYes,
  forcedPosturesDescription: shortJoin,
  professionalGestures: shortJoin,
  overloads: (values) => inOrder(workOverloads, values),
  forcedMovements: anyYes,
  repetitiveMovements: anyYes,
  bodyZones: (values) => inOrder(bodyZones, values),
  handlingOperations: (values) => inOrder(handlingOperations, values),
  handledLoads: shortJoin,
  heaviestLoadKg: largest,
  chemicalAgents: mergedByName(30, (kept, next) => ({
    ...kept,
    exposure: heaviest(exposureRank, [kept.exposure, next.exposure]),
    veryDangerous: kept.veryDangerous || next.veryDangerous,
    carcinogenic: kept.carcinogenic || next.carcinogenic,
    absorbedThroughSkin: kept.absorbedThroughSkin || next.absorbedThroughSkin,
  })),
  biologicalAgents: mergedByName(20, (kept, next) => ({
    ...kept,
    group:
      kept.group === null || next.group === null
        ? (kept.group ?? next.group)
        : Math.max(kept.group, next.group),
  })),
  carcinogens: shortJoin,
  dusts: mergedByName(20, (kept, next) => ({
    ...kept,
    exposure: heaviest(exposureRank, [kept.exposure, next.exposure]),
  })),
  noise: (values) => heaviest(sourceExposureRank, values),
  impulsiveNoise: anyYes,
  vibration: (values) => heaviest(sourceExposureRank, values),
  vibrationZones: (values) => inOrder(vibrationZones, values),
  // A post that is warm in one of its kinds of work and cold in another is the specialist's call.
  microclimate: onlyOne,
  temperatureVariations: anyYes,
  raisedPressure: anyYes,
  ionizingRadiation: anyYes,
  nonIonizingRadiation: anyYes,
  nonIonizingRadiationKind: shortJoin,
  collectiveProtection: longJoin,
  workClothes: shortJoin,
  remarks: longJoin,
};

// A no, „nu este cazul”, no exposure or an empty list.
const saysNothing = (value: unknown) =>
  value === false ||
  value === 'none' ||
  (typeof value === 'string' && isNoAnswerText(value)) ||
  (Array.isArray(value) && value.length === 0);

/**
 * The answers of several sources together: a yes over a no, the heavier over the lighter, lists
 * and texts joined. A question one whole source leaves to the client stays the client's, unless
 * another source answers it yes, which nothing the client says can make lighter, or a copied post
 * answers it with more than a no: the client would be asked what a real post already says. A
 * question no source takes part in is left out of the result.
 *
 * With no whole source, `current` takes part as one more source that is not whole: an „În plus”
 * item alone adds to what the post already says, and replaces nothing (ADR 048).
 *
 * A question whose joined text or list it cannot hold is left out, so the post keeps its answer,
 * and named in `tooLong`.
 */
export function combineRiskSheetSources(
  sources: readonly RiskSheetAnswerSource[],
  current?: RiskSheetAnswers
): { answers: Partial<RiskSheetAnswers>; tooLong: RiskSheetQuestion[] } {
  const all =
    current && !sources.some(({ whole }) => whole)
      ? [{ answers: current, whole: false }, ...sources]
      : sources;
  const combined: Partial<Record<RiskSheetQuestion, unknown>> = {};
  const tooLong: RiskSheetQuestion[] = [];
  for (const question of riskSheetQuestions) {
    const values: unknown[] = [];
    let leftToClient = false;
    let copiedSays = false;
    let opened = false;
    for (const { answers, whole, copied } of all) {
      if (!isRiskSheetQuestionAsked(question, { ...emptyRiskSheetAnswers, ...answers })) continue;
      const value = answers[question];
      if (value !== undefined && value !== null) {
        values.push(value);
        if (copied && !saysNothing(value)) copiedSays = true;
      } else if (whole) leftToClient = true;
      // A follow-up an added item opens is the client's to answer, unless a source already does.
      else if (isFollowUp(question)) opened = true;
    }
    if (values.length === 0 && !leftToClient && !opened) continue;
    const answer =
      values.length === 0 ? null : (combiners[question] as (values: unknown[]) => unknown)(values);
    if (leftToClient && answer !== true && !copiedSays) combined[question] = null;
    else if (answer === overflow) tooLong.push(question);
    else combined[question] = answer;
  }
  return { answers: combined as Partial<RiskSheetAnswers>, tooLong };
}

export const combineRiskSheetAnswers = (
  sources: readonly RiskSheetAnswerSource[],
  current?: RiskSheetAnswers
) => combineRiskSheetSources(sources, current).answers;

/** The questions no kind of work answers: only the client can, so a new choice never clears them. */
export const riskSheetClientQuestions: readonly RiskSheetQuestion[] = riskSheetQuestions.filter(
  (question) =>
    ![...Object.values(riskSheetWorkKindAnswers), ...Object.values(riskSheetWorkExtraAnswers)].some(
      ({ answers }) => question in answers
    )
);

const comparable = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map((item) => JSON.stringify(item)).sort()
    : typeof value === 'string'
      ? foldText(value)
      : value;

export const sameRiskSheetAnswer = (a: unknown, b: unknown) =>
  JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));

const sameItem = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// A list or text that keeps all it held loses nothing the post says. A „nu”, „nu este cazul” or
// no exposure is an answer too, which a yes replaces, unless the specialist asked for that yes by
// ticking the „În plus” item it belongs to.
function onlyAdds(
  question: RiskSheetQuestion,
  before: unknown,
  after: unknown,
  asked: readonly RiskSheetQuestion[]
) {
  if (before === false) return after === true && asked.includes(question);
  if (typeof before === 'string' && typeof after === 'string' && isFreeText(question)) {
    if (isNoAnswerText(before)) return false;
    const kept = new Set(partsOf(after).map(foldText));
    const parts = listParts(before);
    return parts.length > 0 && parts.every((part) => kept.has(foldText(part)));
  }
  if (Array.isArray(before) && Array.isArray(after) && before.length > 0) {
    return before.every((item) => after.some((each) => sameItem(each, item)));
  }
  return false;
}

const carcinogenSources = ['chemicalAgents', 'dusts'] as const satisfies RiskSheetQuestion[];

/**
 * What applying combined answers does to a post: `fills` answers what it leaves open, and
 * `changes` are the questions it already answers otherwise, which the specialist confirms one by
 * one; `additions` are the changes that only add to what the post says, or turn to yes the
 * question of an „În plus” item among `extras`. A question only the client answers is never
 * cleared.
 *
 * `tied` are the agent lists whose new answer names a carcinogen beside the post's „nu este
 * cazul” for carcinogens, which saving would then clear: they are changes, never fills, and go
 * with the carcinogens, which `values` holds for every change as it would be saved.
 */
export function riskSheetWorkChanges(
  current: RiskSheetAnswers,
  combined: Partial<RiskSheetAnswers>,
  extras: readonly RiskSheetWorkExtra[] = []
): {
  fills: Partial<RiskSheetAnswers>;
  changes: RiskSheetQuestion[];
  additions: RiskSheetQuestion[];
  tied: RiskSheetQuestion[];
  values: Partial<RiskSheetAnswers>;
} {
  const fills: Partial<Record<RiskSheetQuestion, unknown>> = {};
  const changes: RiskSheetQuestion[] = [];
  for (const question of riskSheetQuestions) {
    if (!(question in combined)) continue;
    const before = current[question];
    const after = combined[question];
    if (before === null) {
      if (after !== null) fills[question] = after;
    } else if (after === null) {
      if (!riskSheetClientQuestions.includes(question)) changes.push(question);
    } else if (!sameRiskSheetAnswer(before, after)) {
      changes.push(question);
    }
  }
  const tied = carcinogenTies(current, combined);
  const values: Partial<Record<RiskSheetQuestion, unknown>> = { ...combined };
  if (tied.length > 0) {
    for (const question of tied) delete fills[question];
    const carcinogens = settledRiskSheetAnswers({
      ...current,
      ...Object.fromEntries(tied.map((question) => [question, combined[question]])),
      carcinogens: combined.carcinogens ?? current.carcinogens,
    } as RiskSheetAnswers).carcinogens;
    values.carcinogens = carcinogens;
    const rows = new Set([...changes, ...tied, 'carcinogens']);
    changes.splice(0, changes.length, ...riskSheetQuestions.filter((q) => rows.has(q)));
  }
  const asked = extras.map((extra) => riskSheetWorkExtraAnswers[extra].question);
  const additions = changes.filter(
    (question) =>
      question !== 'carcinogens' &&
      !tied.includes(question) &&
      onlyAdds(question, current[question], combined[question], asked)
  );
  return {
    fills: fills as Partial<RiskSheetAnswers>,
    changes,
    additions,
    tied,
    values: values as Partial<RiskSheetAnswers>,
  };
}

function carcinogenTies(
  current: RiskSheetAnswers,
  combined: Partial<RiskSheetAnswers>
): RiskSheetQuestion[] {
  if (current.carcinogens === null || !isNoAnswerText(current.carcinogens)) return [];
  return carcinogenSources.filter(
    (question) =>
      combined[question] !== undefined &&
      !sameRiskSheetAnswer(current[question], combined[question]) &&
      settledRiskSheetAnswers({ ...current, [question]: combined[question] } as RiskSheetAnswers)
        .carcinogens === null
  );
}

type Named = { name: string };

const isNamedList = (value: unknown): value is Named[] =>
  Array.isArray(value) && typeof value[0] === 'object';

const namesOf = (value: unknown) =>
  new Set(isNamedList(value) ? value.map((item) => foldText(item.name)) : []);

const partsOf = (text: unknown) =>
  typeof text === 'string' && !isNoAnswerText(text) ? listParts(text) : [];

// A choice is a string too; only a free text takes any words.
const isFreeText = (question: RiskSheetQuestion) =>
  riskSheetAnswersSchema.shape[question].safeParse('oricare cuvinte').success;

/** What a suggestion adds beyond the answer saved when it was made: its own entry or text. */
function suggestedAddition(
  question: RiskSheetQuestion,
  suggested: unknown,
  saved: unknown
): unknown {
  if (isNamedList(suggested)) {
    const known = namesOf(saved);
    return suggested.filter((item) => !known.has(foldText(item.name)));
  }
  if (Array.isArray(suggested)) {
    return suggested.filter((item) => !(Array.isArray(saved) && saved.includes(item)));
  }
  if (typeof suggested === 'string' && isFreeText(question)) {
    const known = new Set(partsOf(saved).map(foldText));
    if (known.size === 0) return suggested;
    return listParts(suggested)
      .filter((part) => !known.has(foldText(part)))
      .join(', ');
  }
  return suggested;
}

function addedTo(question: RiskSheetQuestion, current: unknown, addition: unknown): unknown {
  if (isNamedList(addition) || (Array.isArray(addition) && isNamedList(current))) {
    const known = namesOf(current);
    const items = (addition as Named[]).filter((item) => !known.has(foldText(item.name)));
    return [...((current as Named[] | null) ?? []), ...items];
  }
  if (Array.isArray(addition)) {
    return (combiners[question] as (values: unknown[]) => unknown)([current ?? [], addition]);
  }
  if (typeof addition === 'string' && isFreeText(question)) {
    const parts = partsOf(current);
    const known = new Set(parts.map(foldText));
    const fresh = listParts(addition).filter((part) => !known.has(foldText(part)));
    if (parts.length === 0) return addition;
    return fresh.length === 0 ? current : [current, ...fresh].join(', ');
  }
  return current ?? addition;
}

export type RiskSheetAddition =
  | { kind: 'added'; value: unknown }
  | { kind: 'unchanged' }
  | { kind: 'chosen_otherwise' }
  | { kind: 'too_long'; limit: number; unit: 'characters' | 'items' };

/**
 * A suggestion accepted over an answer being edited: only what the suggestion itself adds joins
 * the edited answer, which keeps everything else it holds. A single value set otherwise stays.
 * Nothing is ever cleared: what the question cannot hold leaves the answer as it is.
 * `unchanged` also covers a value the schema refuses for another reason than its length, which
 * the save then names.
 */
export function riskSheetAnswerWithSuggestion(
  question: RiskSheetQuestion,
  current: unknown,
  suggested: unknown,
  saved: unknown
): RiskSheetAddition {
  if (suggested === null || suggested === undefined) return { kind: 'unchanged' };
  const addition = suggestedAddition(question, suggested, saved);
  if (Array.isArray(addition) ? addition.length === 0 : addition === '') {
    return { kind: 'unchanged' };
  }
  const isList = Array.isArray(addition) || isFreeText(question);
  if (
    !isList &&
    current !== null &&
    current !== undefined &&
    !sameRiskSheetAnswer(current, addition)
  ) {
    return { kind: 'chosen_otherwise' };
  }
  const value = addedTo(question, current, addition);
  const checked = riskSheetAnswersSchema.shape[question].safeParse(value);
  if (checked.success) return { kind: 'added', value };
  const issue = checked.error.issues.find(
    (each): each is typeof each & { maximum: number } => each.code === 'too_big'
  );
  return issue
    ? {
        kind: 'too_long',
        limit: Number(issue.maximum),
        unit: Array.isArray(value) ? 'items' : 'characters',
      }
    : { kind: 'unchanged' };
}
