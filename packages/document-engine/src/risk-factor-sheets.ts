import {
  bodyZoneGroups,
  bodyZoneLabels,
  exposureLevelLabels,
  handlingOperationLabels,
  handlingOperations,
  isNoAnswerText,
  type LightingKind,
  lightingKindLabels,
  lightingKinds,
  type Microclimate,
  microclimateLabels,
  notApplicableAnswer,
  physicalEffortLabels,
  physicalEfforts,
  type RiskSheetAnswers,
  sanitaryFacilities,
  sanitaryFacilityLabels,
  settledRiskSheetAnswers,
  sheetRiskLabels,
  sheetRisks,
  type SourceExposure,
  sourceExposureLabels,
  unansweredRiskSheetQuestions,
  unansweredWorkplaceRiskSheetQuestions,
  unclassifiedBiologicalGroupLabel,
  vibrationZoneLabels,
  vibrationZones,
  workConditionsLabels,
  type WorkOverload,
  workOverloadLabels,
  type WorkplaceRiskSheetAnswers,
  workPostureLabels,
  workPostures,
  type WorkSetting,
  workSettingLabels,
  workSettings,
  workSurfaceLabels,
  workSurfaces,
} from '@ssm-usor/contracts';

export const riskFactorSheetsTypeKey = 'risk_factor_sheets';

export type RiskFactorSheetWorkplace = {
  /** "Punct de lucru „Atelier”". */
  label: string;
  mobile: boolean;
  answers: WorkplaceRiskSheetAnswers;
};

export type RiskFactorSheetFacts = {
  position: { id: string; name: string; workZone: string | null };
  answers: RiskSheetAnswers;
  /** Where the post's workers work, one or more. */
  workplaces: readonly RiskFactorSheetWorkplace[];
  /** The current workplaces the sheet describes: a worker's copy needs theirs among them. */
  workplaceIds: string[];
  /** The post's individual protective equipment, as document 6 lists it. */
  equipment: readonly string[];
};

type PrintedBuilding = {
  /** " – Punct de lucru „Atelier”" when the sheet names several, else empty. */
  building: string;
  room: string;
  lighting: string;
  facilities: string;
  otherFacilities: string;
};

type PrintedAgent = { agent: string; below: string; above: string };

/**
 * One post's sheet, every line of the model answered (H.G. 355/2007 annex 3). A revision of
 * document 14 keeps it in its snapshot, and a worker's copy is the same sheet with `workerName`,
 * `workerCnp` and `commute` filled in (ADR 048), so it holds no null and nothing of another post.
 */
export type PrintedRiskFactorSheet = {
  positionId: string;
  workplaceIds: string[];
  post: string;
  place: string;
  /** For the list of art. 38, a line per kind of risk. */
  occupationalRisks: string;
  workerName: string;
  workerCnp: string;
  commute: string;
  department: string;
  teamWork: string;
  hoursPerDay: string;
  shifts: string;
  nightShift: string;
  organizedBreaks: string;
  conveyorBelt: string;
  risks: string;
  otherRisks: string;
  companyVehicle: string;
  licenceCategory: string;
  premisesVehicles: string;
  conditions: string;
  operations: string;
  surfaces: string;
  settings: string;
  otherSettings: string;
  fieldTrips: string;
  fieldTripsDescription: string;
  effort: string;
  posture: string;
  forcedPostures: string;
  forcedPosturesKind: string;
  gestures: string;
  overloads: string;
  forcedMovements: string;
  repetitiveMovements: string;
  bodyZones: string;
  handledLoads: string;
  handling: string;
  heaviestLoad: string;
  hasChemicals: string;
  chemicals: (PrintedAgent & { veryDangerous: string; carcinogenic: string; skin: string })[];
  biologicalAgents: string;
  carcinogens: string;
  hasDusts: string;
  dusts: PrintedAgent[];
  noise: string;
  impulsiveNoise: string;
  vibration: string;
  vibrationZones: string;
  microclimate: string;
  temperature: string;
  temperatureVariations: string;
  pressure: string;
  humidity: string;
  radiation: string;
  ionizingRadiation: string;
  ionizingPart: string;
  /** Prints the rubrics of the special part, left blank: they come from the dosimetry record. */
  ionizingExposure: boolean;
  nonIonizingRadiation: string;
  buildings: PrintedBuilding[];
  collectiveProtection: string;
  individualProtection: string;
  workClothes: string;
  remarks: string;
};

/** What document 14 prints, and its revision's snapshot keeps, under `riskFactorSheets`. */
export type PrintedRiskFactorSheets = {
  unit: { address: string; phone: string };
  sheets: PrintedRiskFactorSheet[];
};

const box = (ticked: boolean) => (ticked ? '☒' : '☐');
const filledInForTheWorker = 'se completează la trimiterea la examenul medical';
const dash = '—';

// No-break spaces, so a line never ends between a label and its box.
export const boxed = (label: string, ticked: boolean) =>
  `${label.replace(/ (?=\S+$)/, '\u00a0')}\u00a0${box(ticked)}`;
const boxes = <Value extends string>(
  values: readonly Value[],
  labels: Record<Value, string>,
  ticked: readonly Value[],
  separator = '; '
) => values.map((value) => boxed(labels[value], ticked.includes(value))).join(separator);
const yesNo = (yes: boolean, separator = '; ') =>
  `${boxed('da', yes)}${separator}${boxed('nu', !yes)}`;

const decimal = (value: number) => String(value).replace('.', ',');
// „nu”, „-” or „n/a” typed by hand prints as the model's own words.
const written = (text: string | null) =>
  text === null || isNoAnswerText(text) ? notApplicableAnswer : text.trim();
const applies = (text: string | null) => text !== null && !isNoAnswerText(text);

const neuropsychosensory: readonly WorkOverload[] = ['mental', 'emotional', 'other'];
const senses = ['visual', 'auditory'] as const satisfies readonly WorkOverload[];

// Humidity is never asked, and a hot or cold place says nothing about it. "Nu s-au efectuat
// determinări" would be false where a microclimate report exists.
const unaskedHumidity = 'specifică locului de muncă';
const air: Record<Microclimate, { temperature: string; humidity: string }> = {
  normal: { temperature: 'normală', humidity: 'normală' },
  heat: { temperature: 'ridicată', humidity: unaskedHumidity },
  cold: { temperature: 'scăzută', humidity: unaskedHumidity },
  outdoors: { temperature: 'variabilă cu anotimpul', humidity: 'variabilă cu anotimpul' },
};

/** Settings that put the worker at risk by themselves, unlike the ground or the open air. */
const riskySettings: readonly WorkSetting[] = workSettings.filter(
  (setting) => !['on_ground', 'in_motion', 'open_air'].includes(setting)
);

const limits = (exposure: SourceExposure) => ({
  below: box(exposure === 'below_limit'),
  above: box(exposure === 'above_limit'),
});

function limitLine(exposure: SourceExposure) {
  const { below, above } = limits(exposure);
  const inWords =
    exposure === 'none' || exposure === 'not_measured'
      ? ` (${sourceExposureLabels[exposure]})`
      : '';
  return `<\u00a0V.L.E.\u00a0${below} / >\u00a0V.L.E.\u00a0${above}${inWords}`;
}

const measured = ({ name, exposure }: { name: string; exposure: SourceExposure }) =>
  exposure === 'not_measured' ? `${name} (${exposureLevelLabels.not_measured})` : name;

function printedBuilding(
  { label, mobile, answers }: RiskFactorSheetWorkplace,
  several: boolean
): PrintedBuilding {
  const unanswered = unansweredWorkplaceRiskSheetQuestions(answers, { mobile });
  if (unanswered.length > 0) {
    throw new Error(`The workplace has unanswered questions: ${unanswered.join(', ')}`);
  }
  return {
    building: several ? ` – ${label}` : '',
    room: mobile
      ? 'variabile (pe teren / la beneficiar)'
      : answers.roomSizeVaries
        ? 'variabile (mai multe încăperi)'
        : `L ${decimal(answers.roomLengthM!)} m, l ${decimal(answers.roomWidthM!)} m, H ${decimal(answers.roomHeightM!)} m`,
    lighting: `${boxed('suficient', answers.sufficientLighting!)}; ${boxed('insuficient', !answers.sufficientLighting)} / ${boxes(
      lightingKinds,
      lightingKindLabels,
      [answers.lightingKind as LightingKind]
    )}`,
    facilities: boxes(sanitaryFacilities, sanitaryFacilityLabels, answers.sanitaryFacilities!),
    otherFacilities: written(answers.otherSanitaryFacilities),
  };
}

function occupationalRisks(
  answers: RiskSheetAnswers,
  workplaces: readonly RiskFactorSheetWorkplace[]
) {
  const named = <Value extends string>(values: readonly Value[], labels: Record<Value, string>) =>
    values.map((value) => labels[value]);
  const groups: [string, (string | false | null)[]][] = [
    [
      'Risc de',
      [
        ...named(answers.risks!, sheetRiskLabels),
        answers.repetitiveMovements && 'mișcări repetitive',
      ],
    ],
    ['Alte riscuri', [applies(answers.otherRisks) && answers.otherRisks]],
    [
      'Muncă',
      [
        answers.workConditions !== 'normal' &&
          `în ${workConditionsLabels[answers.workConditions!]}`,
        ...named(
          riskySettings.filter((setting) => answers.workSettings!.includes(setting)),
          workSettingLabels
        ),
        answers.raisedPressure && 'la presiune crescută',
        answers.nightShift && 'în schimb de noapte',
        answers.drivesCompanyVehicle && 'conducerea mașinii instituției',
        answers.drivesOnPremisesOnly && 'conducerea de utilaje/vehicule intrauzinal',
        answers.foodSector && 'în sectorul alimentar',
        answers.carriesWeapon && 'cu port-armă',
      ],
    ],
    [
      'Solicitări',
      [
        ['high', 'very_high'].includes(answers.physicalEffort!) &&
          `efort fizic ${physicalEffortLabels[answers.physicalEffort!]}`,
        answers.forcedPostures && 'poziții forțate, nefiziologice',
        answers.forcedMovements && 'mișcări forțate',
        answers.overloads!.length > 0 &&
          `suprasolicitări ${named(answers.overloads!, workOverloadLabels).join(', ')}`,
        answers.handlingOperations!.length > 0 &&
          `manipulare manuală a maselor, cel mult ${decimal(answers.heaviestLoadKg!)}\u00a0kg`,
      ],
    ],
    ['Agenți chimici', answers.chemicalAgents!.map((agent) => agent.name)],
    ['Agenți biologici', answers.biologicalAgents!.map((agent) => agent.name)],
    ['Agenți cancerigeni', [applies(answers.carcinogens) && answers.carcinogens]],
    ['Pulberi', answers.dusts!.map((dust) => dust.name)],
    [
      'Agenți fizici',
      [
        answers.noise !== 'none' && 'zgomot',
        answers.impulsiveNoise && 'zgomote impulsive',
        answers.vibration !== 'none' && 'vibrații mecanice',
        answers.microclimate !== 'normal' &&
          `microclimat: ${microclimateLabels[answers.microclimate!]}`,
        answers.temperatureVariations && 'variații repetate de temperatură',
        workplaces.some((workplace) => workplace.answers.sufficientLighting === false) &&
          'iluminat insuficient',
        answers.ionizingRadiation && 'radiații ionizante',
        answers.nonIonizingRadiation &&
          `radiații neionizante (${answers.nonIonizingRadiationKind})`,
      ],
    ],
  ];
  const lines = groups.flatMap(([label, risks]) => {
    const present = risks.filter((risk) => typeof risk === 'string' && risk.trim() !== '');
    return present.length > 0 ? [`${label}: ${present.join('; ')}.`] : [];
  });
  if (lines.length > 0) return lines.join('\n');
  // Words that may name a risk, such as "în canale", so the list cannot say there is none.
  return applies(answers.otherWorkSettings)
    ? `Muncă: ${answers.otherWorkSettings}.`
    : 'Fără riscuri profesionale consemnate în fișă.';
}

/** Throws while a question is unanswered, so no blank ever prints as a "no". */
export function buildRiskFactorSheet(facts: RiskFactorSheetFacts): PrintedRiskFactorSheet {
  const answers = settledRiskSheetAnswers(facts.answers);
  const unanswered = unansweredRiskSheetQuestions(answers);
  if (unanswered.length > 0) {
    throw new Error(`The post has unanswered questions: ${unanswered.join(', ')}`);
  }
  if (facts.workplaces.length === 0) throw new Error('The post has no workplace to describe.');
  const several = facts.workplaces.length > 1;
  const overloads = answers.overloads!;
  const zones = answers.bodyZones ?? [];
  const microclimate = air[answers.microclimate!];
  const chemicals = answers.chemicalAgents!;
  const dusts = answers.dusts!;
  return {
    positionId: facts.position.id,
    workplaceIds: facts.workplaceIds,
    post: facts.position.name.trim(),
    place:
      facts.position.workZone?.trim() ||
      facts.workplaces.map((workplace) => workplace.label).join('; '),
    occupationalRisks: occupationalRisks(answers, facts.workplaces),
    workerName: filledInForTheWorker,
    workerCnp: filledInForTheWorker,
    commute: filledInForTheWorker,
    department: written(answers.department),
    teamWork: yesNo(answers.teamWork!, ', '),
    hoursPerDay: decimal(answers.hoursPerDay!),
    shifts: String(answers.shifts),
    nightShift: box(answers.nightShift!),
    organizedBreaks: yesNo(answers.organizedBreaks!, ' sau '),
    conveyorBelt: box(answers.conveyorBelt!),
    risks: [
      boxes(sheetRisks, sheetRiskLabels, answers.risks!, ' / '),
      boxed('mișcări repetitive', answers.repetitiveMovements!),
    ].join(' / '),
    otherRisks: written(answers.otherRisks),
    companyVehicle: yesNo(answers.drivesCompanyVehicle!),
    licenceCategory: written(answers.licenceCategory),
    premisesVehicles: box(answers.drivesOnPremisesOnly!),
    conditions: [
      boxed(`în ${workConditionsLabels.particular}`, answers.workConditions === 'particular'),
      boxed(`în ${workConditionsLabels.special}`, answers.workConditions === 'special'),
      boxed('sector alimentar', answers.foodSector!),
      boxed('port-armă', answers.carriesWeapon!),
    ].join(' / '),
    operations: written(answers.operations),
    surfaces: boxes(workSurfaces, workSurfaceLabels, answers.workSurfaces!),
    settings: boxes(workSettings, workSettingLabels, answers.workSettings!, ' / '),
    otherSettings: written(answers.otherWorkSettings),
    fieldTrips: yesNo(answers.fieldTrips!),
    fieldTripsDescription: written(answers.fieldTripsDescription),
    effort: boxes(physicalEfforts, physicalEffortLabels, [answers.physicalEffort!]),
    posture: boxes(workPostures, workPostureLabels, [answers.posture!]),
    forcedPostures: yesNo(answers.forcedPostures!),
    forcedPosturesKind: written(answers.forcedPosturesDescription),
    gestures: written(answers.professionalGestures),
    overloads: [
      boxes(senses, workOverloadLabels, overloads),
      `${boxed(
        'suprasolicitări neuropsihosenzoriale',
        overloads.some((overload) => neuropsychosensory.includes(overload))
      )}, dacă da: ${boxes(neuropsychosensory, workOverloadLabels, overloads)}`,
    ].join('; '),
    forcedMovements: yesNo(answers.forcedMovements!),
    repetitiveMovements: yesNo(answers.repetitiveMovements!),
    bodyZones: bodyZoneGroups
      .map(
        (group) =>
          `${group.label} (${group.zones
            .map((zone) => `${bodyZoneLabels[zone]}: ${yesNo(zones.includes(zone))}`)
            .join(', ')})`
      )
      .join(', '),
    handledLoads: written(answers.handledLoads),
    handling: boxes(handlingOperations, handlingOperationLabels, answers.handlingOperations!),
    heaviestLoad:
      answers.heaviestLoadKg === null
        ? notApplicableAnswer
        : `${decimal(answers.heaviestLoadKg)}\u00a0kg`,
    hasChemicals: yesNo(chemicals.length > 0),
    chemicals:
      chemicals.length > 0
        ? chemicals.map((agent) => ({
            agent: measured(agent),
            ...limits(agent.exposure),
            veryDangerous: box(agent.veryDangerous),
            carcinogenic: box(agent.carcinogenic),
            skin: box(agent.absorbedThroughSkin),
          }))
        : [
            {
              agent: notApplicableAnswer,
              below: dash,
              above: dash,
              veryDangerous: dash,
              carcinogenic: dash,
              skin: dash,
            },
          ],
    biologicalAgents:
      answers.biologicalAgents!.length > 0
        ? answers
            .biologicalAgents!.map(
              (agent) =>
                `${agent.name}, Grupa\u00a0${agent.group ?? unclassifiedBiologicalGroupLabel}`
            )
            .join('; ')
        : `${notApplicableAnswer}, Grupa: ${notApplicableAnswer}`,
    carcinogens: written(answers.carcinogens),
    hasDusts: yesNo(dusts.length > 0),
    dusts:
      dusts.length > 0
        ? dusts.map((dust) => ({ agent: measured(dust), ...limits(dust.exposure) }))
        : [{ agent: notApplicableAnswer, below: dash, above: dash }],
    noise: limitLine(answers.noise!),
    impulsiveNoise: yesNo(answers.impulsiveNoise === true, ' / '),
    vibration: limitLine(answers.vibration!),
    vibrationZones: boxes(vibrationZones, vibrationZoneLabels, answers.vibrationZones ?? []),
    microclimate: microclimateLabels[answers.microclimate!],
    temperature: microclimate.temperature,
    temperatureVariations: yesNo(answers.temperatureVariations!, ' '),
    pressure: answers.raisedPressure ? 'crescută' : 'normală (atmosferică)',
    humidity: microclimate.humidity,
    radiation: yesNo(answers.ionizingRadiation! || answers.nonIonizingRadiation!),
    ionizingRadiation: yesNo(answers.ionizingRadiation!),
    ionizingPart: answers.ionizingRadiation
      ? 'se completează de mână, din evidența dozimetrică individuală a lucrătorului, înainte de semnare.'
      : notApplicableAnswer,
    ionizingExposure: answers.ionizingRadiation!,
    nonIonizingRadiation: written(answers.nonIonizingRadiationKind),
    buildings: facts.workplaces.map((workplace) => printedBuilding(workplace, several)),
    collectiveProtection: written(answers.collectiveProtection),
    individualProtection: facts.equipment.length
      ? [...new Set(facts.equipment.map((item) => item.trim()))].join('; ')
      : notApplicableAnswer,
    workClothes: written(answers.workClothes),
    remarks:
      answers.remarks === null || isNoAnswerText(answers.remarks)
        ? 'nu sunt'
        : answers.remarks.trim(),
  };
}
