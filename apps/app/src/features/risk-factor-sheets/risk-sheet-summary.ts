import {
  bodyZoneLabels,
  bodyZones,
  exposureLevelLabels,
  handlingOperationLabels,
  isNotApplicableAnswer,
  lightingKindLabels,
  microclimateLabels,
  notApplicableAnswer,
  physicalEffortLabels,
  type RiskSheetAnswers,
  type RiskSheetQuestion,
  type RiskSheetSection,
  riskSheetSections,
  type RiskSheetSuggestion,
  sanitaryFacilityLabels,
  type SheetRisk,
  sheetRiskLabels,
  sourceExposureLabels,
  unansweredRiskSheetQuestions,
  unansweredWorkplaceRiskSheetQuestions,
  unclassifiedBiologicalGroupLabel,
  vibrationZoneLabels,
  workConditionsLabels,
  workOverloadLabels,
  type WorkplaceRiskSheetAnswers,
  type WorkplaceRiskSheetQuestion,
  workPostureLabels,
  workSettingLabels,
  workSurfaceLabels,
} from '@ssm-usor/contracts';

import { riskSheetQuestionInfo } from './risk-sheet-questions';

export interface GroupSummary {
  said: string;
  no: string[];
  missing: string[];
}

const capitalized = (text: string) => text.charAt(0).toLocaleUpperCase('ro') + text.slice(1);

export const joinedWithAnd = (items: readonly string[]) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} și ${items.at(-1)}`;

const decimal = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1 });
export const formatDecimal = (value: number) => decimal.format(value);

// Romanian puts „de” between a number from twenty up and its noun: „24 de ore”.
const withDe = (value: number) => Number.isInteger(value) && value % 100 >= 20;

export const hoursText = (hours: number) =>
  hours === 1 ? 'o oră' : `${formatDecimal(hours)} ${withDe(hours) ? 'de ' : ''}ore`;

const shiftWords = ['un schimb', 'două schimburi', 'trei schimburi', 'patru schimburi'];

// „joasă, medie tensiune” reads as two items in a list of risks.
const riskLabel = (risk: SheetRisk) =>
  risk === 'low_medium_voltage' ? 'joasă sau medie tensiune' : sheetRiskLabels[risk];

const realText = (text: string | null) => (text && !isNotApplicableAnswer(text) ? text : null);

type Lines = { said: (string | null | false | undefined)[]; no: (string | false)[] };

function summaryOf(lines: Lines, missing: string[]): GroupSummary {
  const said = lines.said.filter((part): part is string => Boolean(part)).join('; ');
  return {
    said: said ? capitalized(said) : '',
    no: lines.no.filter((part): part is string => Boolean(part)),
    missing,
  };
}

const no = (answer: boolean | null, label: string) => answer === false && label;
const yes = (answer: boolean | null, label: string) => answer === true && label;
const isNone = (list: readonly unknown[] | null) => list !== null && list.length === 0;

function organizationLines(a: RiskSheetAnswers): Lines {
  const department = realText(a.department);
  return {
    said: [
      yes(a.teamWork, 'lucru în echipă'),
      a.hoursPerDay !== null && `${hoursText(a.hoursPerDay)} pe zi`,
      a.shifts !== null && shiftWords[a.shifts - 1],
      yes(a.nightShift, 'schimb de noapte'),
      yes(a.organizedBreaks, 'pauze organizate'),
      yes(a.conveyorBelt, 'bandă rulantă'),
      department && `secția sau departamentul: ${department}`,
    ],
    no: [
      no(a.teamWork, 'lucru în echipă'),
      no(a.nightShift, 'schimb de noapte'),
      no(a.organizedBreaks, 'pauze organizate'),
      no(a.conveyorBelt, 'bandă rulantă'),
      a.department !== null && !department && 'secție sau departament',
    ],
  };
}

function risksLines(a: RiskSheetAnswers): Lines {
  return {
    said: [a.risks?.map(riskLabel).join(', '), realText(a.otherRisks)],
    no: [
      isNone(a.risks) && 'riscurile din listă',
      a.otherRisks !== null && !realText(a.otherRisks) && 'alte riscuri',
    ],
  };
}

function conditionsLines(a: RiskSheetAnswers): Lines {
  return {
    said: [
      a.operations,
      a.workConditions && workConditionsLabels[a.workConditions],
      yes(a.foodSector, 'sectorul alimentar'),
      a.drivesCompanyVehicle === true &&
        `conduce mașina firmei${a.licenceCategory ? `, permis categoria ${a.licenceCategory}` : ''}`,
      yes(a.drivesOnPremisesOnly, 'conduce utilaje în incintă'),
      yes(a.carriesWeapon, 'port-armă'),
    ],
    no: [
      no(a.foodSector, 'sectorul alimentar'),
      no(a.drivesCompanyVehicle, 'conduce mașina firmei'),
      no(a.drivesOnPremisesOnly, 'conduce utilaje în incintă'),
      no(a.carriesWeapon, 'port-armă'),
    ],
  };
}

function spaceLines(a: RiskSheetAnswers): Lines {
  return {
    said: [
      a.workSurfaces &&
        `suprafață ${a.workSurfaces.map((surface) => workSurfaceLabels[surface]).join(', ')}`,
      a.workSettings?.map((setting) => workSettingLabels[setting]).join(', '),
      realText(a.otherWorkSettings),
      a.fieldTrips === true &&
        `deplasări pe teren${a.fieldTripsDescription ? `: ${a.fieldTripsDescription}` : ''}`,
    ],
    no: [isNone(a.workSettings) && 'locurile din listă', no(a.fieldTrips, 'deplasări pe teren')],
  };
}

function handlingText(a: RiskSheetAnswers) {
  if (!a.handlingOperations?.length) return null;
  const operations = joinedWithAnd(a.handlingOperations.map((op) => handlingOperationLabels[op]));
  return `${operations}${a.handledLoads ? ` de ${a.handledLoads}` : ''}${
    a.heaviestLoadKg !== null ? `, cel mult ${formatDecimal(a.heaviestLoadKg)} kg` : ''
  }`;
}

function movementsText(a: RiskSheetAnswers) {
  const kinds = [
    yes(a.forcedMovements, 'forțate'),
    yes(a.repetitiveMovements, 'repetitive'),
  ].filter(Boolean) as string[];
  if (kinds.length === 0) return null;
  const zones = a.bodyZones?.length
    ? ` (${bodyZones
        .filter((zone) => a.bodyZones?.includes(zone))
        .map((zone) => bodyZoneLabels[zone])
        .join(', ')})`
    : '';
  return `mișcări ${kinds.join(' și ')}${zones}`;
}

function loadLines(a: RiskSheetAnswers): Lines {
  return {
    said: [
      a.physicalEffort && `efort ${physicalEffortLabels[a.physicalEffort]}`,
      a.posture && `poziție ${workPostureLabels[a.posture]}`,
      a.forcedPostures === true &&
        `poziții forțate${a.forcedPosturesDescription ? `: ${a.forcedPosturesDescription}` : ''}`,
      handlingText(a),
      movementsText(a),
      a.overloads?.length
        ? `suprasolicitări ${joinedWithAnd(a.overloads.map((overload) => workOverloadLabels[overload]))}`
        : null,
      a.professionalGestures,
    ],
    no: [
      isNone(a.handlingOperations) && 'manipulare manuală',
      no(a.forcedPostures, 'poziții forțate'),
      no(a.forcedMovements, 'mișcări forțate'),
      no(a.repetitiveMovements, 'mișcări repetitive'),
      isNone(a.overloads) && 'suprasolicitări',
    ],
  };
}

export const chemicalAgentText = (agent: NonNullable<RiskSheetAnswers['chemicalAgents']>[number]) =>
  `${agent.name} (${[
    exposureLevelLabels[agent.exposure],
    agent.veryDangerous && 'foarte periculos',
    agent.carcinogenic && 'cancerigen',
    agent.absorbedThroughSkin && 'se absoarbe prin piele',
  ]
    .filter(Boolean)
    .join(', ')})`;

export const biologicalAgentText = (
  agent: NonNullable<RiskSheetAnswers['biologicalAgents']>[number]
) => `${agent.name} (grupa ${agent.group ?? unclassifiedBiologicalGroupLabel})`;

export const dustText = (dust: NonNullable<RiskSheetAnswers['dusts']>[number]) =>
  `${dust.name} (${exposureLevelLabels[dust.exposure]})`;

function exposuresLines(a: RiskSheetAnswers): Lines {
  const vibrationZones = a.vibrationZones?.length
    ? `, ${a.vibrationZones.map((zone) => vibrationZoneLabels[zone]).join(', ')}`
    : '';
  return {
    said: [
      a.microclimate && `microclimat ${microclimateLabels[a.microclimate]}`,
      ...(a.chemicalAgents ?? []).map(chemicalAgentText),
      ...(a.dusts ?? []).map(dustText),
      ...(a.biologicalAgents ?? []).map(biologicalAgentText),
      realText(a.carcinogens) && `noxe cancerigene: ${a.carcinogens}`,
      a.noise && a.noise !== 'none' && `zgomot (${sourceExposureLabels[a.noise]})`,
      yes(a.impulsiveNoise, 'zgomot de impact'),
      a.vibration &&
        a.vibration !== 'none' &&
        `vibrații (${sourceExposureLabels[a.vibration]}${vibrationZones})`,
      yes(a.temperatureVariations, 'variații repetate de temperatură'),
      yes(a.raisedPressure, 'presiune crescută'),
      yes(a.ionizingRadiation, 'radiații ionizante'),
      a.nonIonizingRadiation === true &&
        `radiații neionizante${a.nonIonizingRadiationKind ? `: ${a.nonIonizingRadiationKind}` : ''}`,
    ],
    no: [
      isNone(a.chemicalAgents) && 'agenți chimici',
      isNone(a.dusts) && 'pulberi',
      isNone(a.biologicalAgents) && 'agenți biologici',
      a.carcinogens !== null && !realText(a.carcinogens) && 'noxe cancerigene',
      a.noise === 'none' && 'zgomot',
      a.vibration === 'none' && 'vibrații',
      no(a.temperatureVariations, 'variații repetate de temperatură'),
      no(a.raisedPressure, 'presiune crescută'),
      ...(a.ionizingRadiation === false && a.nonIonizingRadiation === false
        ? ['radiații']
        : [
            no(a.ionizingRadiation, 'radiații ionizante'),
            no(a.nonIonizingRadiation, 'radiații neionizante'),
          ]),
      no(a.impulsiveNoise, 'zgomot de impact'),
    ],
  };
}

function protectionLines(a: RiskSheetAnswers): Lines {
  return {
    said: [
      realText(a.collectiveProtection),
      realText(a.workClothes) && `echipament de lucru: ${a.workClothes}`,
      a.remarks && `observații: ${a.remarks}`,
    ],
    no: [
      a.collectiveProtection !== null && !realText(a.collectiveProtection) && 'protecție colectivă',
      a.workClothes !== null && !realText(a.workClothes) && 'echipament de lucru',
    ],
  };
}

const groupLines: Record<RiskSheetSection, (answers: RiskSheetAnswers) => Lines> = {
  organization: organizationLines,
  risks: risksLines,
  conditions: conditionsLines,
  space: spaceLines,
  load: loadLines,
  exposures: exposuresLines,
  protection: protectionLines,
};

export function unansweredInGroup(group: RiskSheetSection, answers: RiskSheetAnswers) {
  const questions: readonly RiskSheetQuestion[] = riskSheetSections[group];
  return unansweredRiskSheetQuestions(answers).filter((question) => questions.includes(question));
}

export function riskSheetGroupSummary(
  group: RiskSheetSection,
  answers: RiskSheetAnswers
): GroupSummary {
  return summaryOf(
    groupLines[group](answers),
    unansweredInGroup(group, answers).map((question) => riskSheetQuestionInfo[question].missing)
  );
}

export function riskSheetAnswerText<Question extends RiskSheetQuestion>(
  question: Question,
  value: RiskSheetAnswers[Question]
): string {
  if (value === null) return 'fără răspuns';
  const { control } = riskSheetQuestionInfo[question];
  if (typeof value === 'boolean') return value ? 'da' : 'nu';
  if (typeof value === 'number') {
    return control.kind === 'number' && control.unit === 'ore'
      ? hoursText(value)
      : control.kind === 'number'
        ? `${formatDecimal(value)} ${control.unit}`
        : String(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return notApplicableAnswer;
    if (control.kind === 'agents') {
      return (value as { name: string }[])
        .map((item) =>
          control.agent === 'chemical'
            ? chemicalAgentText(item as Parameters<typeof chemicalAgentText>[0])
            : control.agent === 'dust'
              ? dustText(item as Parameters<typeof dustText>[0])
              : biologicalAgentText(item as Parameters<typeof biologicalAgentText>[0])
        )
        .join(', ');
    }
    if (control.kind === 'multi') {
      return control.options
        .filter((option) => (value as string[]).includes(option.value))
        .map((option) => option.label)
        .join(', ');
    }
  }
  if (control.kind === 'choice') {
    return control.options.find((option) => option.value === String(value))?.label ?? String(value);
  }
  return String(value);
}

const workplaceMissing: Record<WorkplaceRiskSheetQuestion, string> = {
  sanitaryFacilities: 'anexele igienico-sanitare',
  lighting: 'iluminatul',
  roomSize: 'dimensiunile încăperii',
};

export function workplaceSheetSummary(
  answers: WorkplaceRiskSheetAnswers,
  { mobile }: { mobile: boolean }
): GroupSummary {
  const { roomLengthM: length, roomWidthM: width, roomHeightM: height } = answers;
  const facilities = answers.sanitaryFacilities && [
    ...answers.sanitaryFacilities.map((facility) => sanitaryFacilityLabels[facility]),
    ...(answers.otherSanitaryFacilities ? [answers.otherSanitaryFacilities] : []),
  ];
  return summaryOf(
    {
      said: [
        mobile
          ? 'dimensiuni variabile (pe teren / la beneficiar)'
          : answers.roomSizeVaries
            ? 'încăperi de mărimi diferite'
            : length !== null &&
              width !== null &&
              height !== null &&
              `${[length, width, height].map(formatDecimal).join(' × ')} m`,
        answers.sufficientLighting !== null &&
          answers.lightingKind !== null &&
          `iluminat ${answers.sufficientLighting ? 'suficient' : 'insuficient'}, ${lightingKindLabels[answers.lightingKind]}`,
        facilities?.length ? facilities.join(', ') : null,
      ],
      no: [facilities?.length === 0 && 'anexe igienico-sanitare'],
    },
    unansweredWorkplaceRiskSheetQuestions(answers, { mobile }).map(
      (question) => workplaceMissing[question]
    )
  );
}

const added = (before: string | null, after: string) =>
  realText(before) && after.startsWith(before!)
    ? after.slice(before!.length).replace(/^[,;]\s*/, '')
    : after;

export function suggestionText(suggestion: RiskSheetSuggestion, saved: RiskSheetAnswers): string {
  const value = suggestion.answers[suggestion.question];
  switch (suggestion.question) {
    case 'risks': {
      const risks = (value as SheetRisk[]).filter((risk) => !saved.risks?.includes(risk));
      return `risc de ${risks.map(riskLabel).join(', ')}`;
    }
    case 'otherRisks':
      return `alt risc, ${added(saved.otherRisks, value as string)}`;
    case 'chemicalAgents':
    case 'biologicalAgents':
    case 'dusts': {
      const names = new Set(
        (saved[suggestion.question] ?? []).map((item: { name: string }) => item.name)
      );
      const newNames = (value as { name: string }[])
        .filter((item) => !names.has(item.name))
        .map((item) => item.name)
        .join(', ');
      const kind = {
        chemicalAgents: 'agent chimic',
        biologicalAgents: 'agent biologic',
        dusts: 'pulberi',
      }[suggestion.question];
      return `${kind}, ${newNames}`;
    }
    case 'noise':
      return 'zgomot, fără determinări';
    case 'vibration':
      return 'vibrații, fără determinări';
    case 'microclimate':
      return `microclimat: ${riskSheetAnswerText('microclimate', value as RiskSheetAnswers['microclimate'])}`;
    case 'ionizingRadiation':
      return 'radiații ionizante';
    case 'nonIonizingRadiation': {
      const kind = suggestion.answers.nonIonizingRadiationKind;
      return `radiații neionizante${kind ? `: ${kind}` : ''}`;
    }
    case 'collectiveProtection':
      return `protecție colectivă: ${value as string}`;
    case 'operations':
      return `operațiunile executate: ${value as string}`;
    default:
      return `${riskSheetQuestionInfo[suggestion.question].label.toLocaleLowerCase('ro')}: ${riskSheetAnswerText(
        suggestion.question,
        value as never
      )}`;
  }
}

const quoted = (evidence: readonly string[]) => evidence.map((text) => `„${text}”`).join(', ');

export function suggestionBasisText(suggestion: RiskSheetSuggestion): string {
  const many = suggestion.evidence.length > 1;
  switch (suggestion.basis) {
    case 'risk_factors':
      return `Din fișa de evaluare a riscurilor: ${quoted(suggestion.evidence)}.`;
    case 'technical_measures':
      return `${many ? 'Măsuri tehnice' : 'Măsură tehnică'} din fișa de evaluare: ${quoted(suggestion.evidence)}. ${many ? 'Există deja' : 'Există deja'} la client?`;
    case 'activities':
      return `Din activitățile postului: ${quoted(suggestion.evidence)}.`;
    case 'fire_substances':
      return `Din substanțele periculoase ale clientului: ${quoted(suggestion.evidence)}. Se folosește și pe acest post?`;
  }
}
