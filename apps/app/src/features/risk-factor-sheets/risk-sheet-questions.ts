import {
  bodyZoneGroups,
  bodyZoneLabels,
  handlingOperationLabels,
  handlingOperations,
  microclimateLabels,
  microclimates,
  physicalEffortLabels,
  physicalEfforts,
  riskSheetLongTextMaxLength,
  type RiskSheetQuestion,
  type RiskSheetSection,
  riskSheetShortTextMaxLength,
  sheetRiskLabels,
  sheetRisks,
  sourceExposureLabels,
  sourceExposures,
  vibrationZoneLabels,
  vibrationZones,
  workConditions,
  workConditionsLabels,
  workOverloadLabels,
  workOverloads,
  workPostureLabels,
  workPostures,
  workSettingLabels,
  workSettings,
  workSurfaceLabels,
  workSurfaces,
} from '@ssm-usor/contracts';
import type { HelpTopic } from '@ssm-usor/help-topics/topics';

type Option<T extends string> = { value: T; label: string };

const optionsOf = <T extends string>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value) => ({ value, label: labels[value] }));

export type QuestionControl =
  | { kind: 'text'; max: number; long?: boolean; notApplicable?: boolean; placeholder?: string }
  | { kind: 'yesNo' }
  | { kind: 'choice'; options: Option<string>[]; phone: 'two-columns' | 'stacked' | 'one-row' }
  | {
      kind: 'multi';
      options: Option<string>[];
      groups?: readonly { label: string; values: readonly string[] }[];
      none?: string;
    }
  | { kind: 'number'; unit: string; min: number; max: number }
  | { kind: 'agents'; agent: 'chemical' | 'biological' | 'dust' };

export interface QuestionInfo {
  label: string;
  missing: string;
  control: QuestionControl;
  help?: HelpTopic;
}

const yesNo = { kind: 'yesNo' } as const;
const shortText = { kind: 'text', max: riskSheetShortTextMaxLength } as const;
const longText = { kind: 'text', max: riskSheetLongTextMaxLength, long: true } as const;
const exposure = {
  kind: 'choice',
  options: optionsOf(sourceExposures, sourceExposureLabels),
  phone: 'stacked',
} as const;

export const riskSheetQuestionInfo: Record<RiskSheetQuestion, QuestionInfo> = {
  department: {
    label: 'Secția sau departamentul',
    missing: 'secția sau departamentul',
    control: { ...shortText, notApplicable: true },
  },
  teamWork: {
    label: 'Lucru în echipă',
    missing: 'lucru în echipă',
    control: yesNo,
  },
  hoursPerDay: {
    label: 'Ore pe zi',
    missing: 'orele pe zi',
    control: { kind: 'number', unit: 'ore', min: 0.5, max: 24 },
  },
  shifts: {
    label: 'Schimburi',
    missing: 'numărul de schimburi',
    control: {
      kind: 'choice',
      options: ['1', '2', '3', '4'].map((value) => ({ value, label: value })),
      phone: 'one-row',
    },
  },
  nightShift: {
    label: 'Schimb de noapte',
    missing: 'schimb de noapte',
    control: yesNo,
  },
  organizedBreaks: {
    label: 'Pauze organizate',
    missing: 'pauze organizate',
    control: yesNo,
  },
  conveyorBelt: {
    label: 'Bandă rulantă',
    missing: 'bandă rulantă',
    control: yesNo,
  },
  risks: {
    label: 'Risc de',
    missing: 'riscurile din listă',
    control: { kind: 'multi', options: optionsOf(sheetRisks, sheetRiskLabels), none: 'niciunul' },
  },
  otherRisks: {
    label: 'Alte riscuri',
    missing: 'alte riscuri',
    control: { ...shortText, notApplicable: true },
  },
  drivesCompanyVehicle: {
    label: 'Conduce mașina firmei',
    missing: 'conduce mașina firmei',
    control: yesNo,
  },
  licenceCategory: {
    label: 'Categoria permisului',
    missing: 'categoria permisului',
    control: { kind: 'text', max: 40, placeholder: 'de exemplu, B' },
  },
  drivesOnPremisesOnly: {
    label: 'Conduce utilaje numai în incintă',
    missing: 'conduce utilaje în incintă',
    control: yesNo,
  },
  workConditions: {
    label: 'Condiții normale, deosebite sau speciale',
    missing: 'încadrarea condițiilor de muncă',
    control: {
      kind: 'choice',
      options: optionsOf(workConditions, workConditionsLabels),
      phone: 'stacked',
    },
    help: 'medicina-muncii.incadrare',
  },
  foodSector: {
    label: 'Lucrează în sectorul alimentar',
    missing: 'lucrează în sectorul alimentar',
    control: yesNo,
  },
  carriesWeapon: {
    label: 'Port-armă',
    missing: 'port-armă',
    control: yesNo,
  },
  operations: {
    label: 'Operațiuni executate',
    missing: 'operațiunile executate',
    control: longText,
  },
  workSurfaces: {
    label: 'Suprafața de lucru',
    missing: 'suprafața de lucru',
    control: { kind: 'multi', options: optionsOf(workSurfaces, workSurfaceLabels) },
  },
  workSettings: {
    label: 'Unde se lucrează',
    missing: 'unde se lucrează',
    control: {
      kind: 'multi',
      options: optionsOf(workSettings, workSettingLabels),
      none: 'niciunul din listă',
    },
  },
  otherWorkSettings: {
    label: 'Alte precizări',
    missing: 'alte precizări despre locul de muncă',
    control: { ...shortText, notApplicable: true, placeholder: 'de exemplu, în spațiu închis' },
  },
  fieldTrips: {
    label: 'Deplasări pe teren',
    missing: 'deplasări pe teren',
    control: yesNo,
  },
  fieldTripsDescription: {
    label: 'Ce deplasări',
    missing: 'ce deplasări',
    control: shortText,
  },
  physicalEffort: {
    label: 'Efort fizic',
    missing: 'efortul fizic',
    control: {
      kind: 'choice',
      options: optionsOf(physicalEfforts, physicalEffortLabels),
      phone: 'two-columns',
    },
  },
  posture: {
    label: 'Poziția de lucru',
    missing: 'poziția de lucru',
    control: {
      kind: 'choice',
      options: optionsOf(workPostures, workPostureLabels),
      phone: 'two-columns',
    },
  },
  forcedPostures: {
    label: 'Poziții forțate',
    missing: 'poziții forțate',
    control: yesNo,
  },
  forcedPosturesDescription: {
    label: 'Ce poziții forțate',
    missing: 'ce poziții forțate',
    control: { ...shortText, placeholder: 'de exemplu, aplecat, în genunchi' },
  },
  professionalGestures: {
    label: 'Gesturi profesionale',
    missing: 'gesturile profesionale',
    control: shortText,
  },
  overloads: {
    label: 'Suprasolicitări',
    missing: 'suprasolicitările',
    control: {
      kind: 'multi',
      options: optionsOf(workOverloads, workOverloadLabels),
      none: 'niciuna',
    },
  },
  forcedMovements: {
    label: 'Mișcări forțate',
    missing: 'mișcări forțate',
    control: yesNo,
  },
  repetitiveMovements: {
    label: 'Mișcări repetitive',
    missing: 'mișcări repetitive',
    control: yesNo,
  },
  bodyZones: {
    label: 'Zone solicitate',
    missing: 'zonele solicitate',
    control: {
      kind: 'multi',
      options: optionsOf(
        bodyZoneGroups.flatMap((group) => group.zones),
        bodyZoneLabels
      ),
      groups: bodyZoneGroups.map(({ label, zones }) => ({ label, values: zones })),
    },
  },
  handlingOperations: {
    label: 'Manipulare manuală',
    missing: 'manipularea manuală',
    control: {
      kind: 'multi',
      options: optionsOf(handlingOperations, handlingOperationLabels),
      none: 'niciuna',
    },
  },
  handledLoads: {
    label: 'Ce se manipulează',
    missing: 'ce se manipulează',
    control: { ...shortText, placeholder: 'de exemplu, marfă ambalată, cutii' },
  },
  heaviestLoadKg: {
    label: 'Greutatea maximă manipulată',
    missing: 'greutatea maximă manipulată',
    control: { kind: 'number', unit: 'kg', min: 0.5, max: 1000 },
  },
  chemicalAgents: {
    label: 'Agenți chimici',
    missing: 'agenții chimici',
    control: { kind: 'agents', agent: 'chemical' },
  },
  biologicalAgents: {
    label: 'Agenți biologici',
    missing: 'agenții biologici',
    control: { kind: 'agents', agent: 'biological' },
  },
  carcinogens: {
    label: 'Noxe cancerigene',
    missing: 'noxele cancerigene',
    control: { ...shortText, notApplicable: true },
    help: 'medicina-muncii.cancerigene',
  },
  dusts: {
    label: 'Pulberi',
    missing: 'pulberile',
    control: { kind: 'agents', agent: 'dust' },
  },
  noise: {
    label: 'Zgomot',
    missing: 'zgomotul',
    control: exposure,
  },
  impulsiveNoise: {
    label: 'Zgomot de impact',
    missing: 'zgomot de impact',
    control: yesNo,
  },
  vibration: {
    label: 'Vibrații',
    missing: 'vibrațiile',
    control: exposure,
  },
  vibrationZones: {
    label: 'Zonele expuse la vibrații',
    missing: 'zonele expuse la vibrații',
    control: { kind: 'multi', options: optionsOf(vibrationZones, vibrationZoneLabels) },
  },
  microclimate: {
    label: 'Microclimat',
    missing: 'microclimatul',
    control: {
      kind: 'choice',
      options: optionsOf(microclimates, microclimateLabels),
      phone: 'stacked',
    },
  },
  temperatureVariations: {
    label: 'Variații repetate de temperatură',
    missing: 'variații repetate de temperatură',
    control: yesNo,
  },
  raisedPressure: {
    label: 'Presiune crescută',
    missing: 'presiune crescută',
    control: yesNo,
  },
  ionizingRadiation: {
    label: 'Radiații ionizante',
    missing: 'radiații ionizante',
    control: yesNo,
    help: 'medicina-muncii.ionizante',
  },
  nonIonizingRadiation: {
    label: 'Radiații neionizante',
    missing: 'radiații neionizante',
    control: yesNo,
  },
  nonIonizingRadiationKind: {
    label: 'Felul radiațiilor neionizante',
    missing: 'felul radiațiilor neionizante',
    control: { ...shortText, placeholder: 'de exemplu, ultraviolete' },
  },
  collectiveProtection: {
    label: 'Protecție colectivă',
    missing: 'protecție colectivă',
    control: { ...longText, notApplicable: true },
  },
  workClothes: {
    label: 'Echipament de lucru',
    missing: 'echipament de lucru',
    control: { ...shortText, notApplicable: true, placeholder: 'de exemplu, șorț și bonetă' },
    help: 'medicina-muncii.echipament-lucru',
  },
  remarks: {
    label: 'Observații',
    missing: 'observații',
    control: longText,
  },
};

export const riskSheetGroups: readonly {
  key: RiskSheetSection;
  title: string;
  help?: HelpTopic;
}[] = [
  { key: 'organization', title: 'Organizarea muncii' },
  { key: 'risks', title: 'Riscuri' },
  { key: 'conditions', title: 'Condiții de muncă' },
  { key: 'space', title: 'Spațiul de lucru' },
  { key: 'load', title: 'Efort și solicitări' },
  { key: 'exposures', title: 'Expuneri', help: 'medicina-muncii.expuneri' },
  { key: 'protection', title: 'Protecție' },
];
