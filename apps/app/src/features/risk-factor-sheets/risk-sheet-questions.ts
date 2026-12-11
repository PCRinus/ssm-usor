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
  help: HelpTopic;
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
    help: 'medicina-muncii.sectie',
  },
  teamWork: {
    label: 'Lucru în echipă',
    missing: 'lucru în echipă',
    control: yesNo,
    help: 'medicina-muncii.echipa',
  },
  hoursPerDay: {
    label: 'Ore pe zi',
    missing: 'orele pe zi',
    control: { kind: 'number', unit: 'ore', min: 0.5, max: 24 },
    help: 'medicina-muncii.ore',
  },
  shifts: {
    label: 'Schimburi',
    missing: 'numărul de schimburi',
    control: {
      kind: 'choice',
      options: ['1', '2', '3', '4'].map((value) => ({ value, label: value })),
      phone: 'one-row',
    },
    help: 'medicina-muncii.schimburi',
  },
  nightShift: {
    label: 'Schimb de noapte',
    missing: 'schimb de noapte',
    control: yesNo,
    help: 'medicina-muncii.noapte',
  },
  organizedBreaks: {
    label: 'Pauze organizate',
    missing: 'pauze organizate',
    control: yesNo,
    help: 'medicina-muncii.pauze',
  },
  conveyorBelt: {
    label: 'Bandă rulantă',
    missing: 'bandă rulantă',
    control: yesNo,
    help: 'medicina-muncii.banda',
  },
  risks: {
    label: 'Risc de',
    missing: 'riscurile din listă',
    control: { kind: 'multi', options: optionsOf(sheetRisks, sheetRiskLabels), none: 'niciunul' },
    help: 'medicina-muncii.risc-de',
  },
  otherRisks: {
    label: 'Alte riscuri',
    missing: 'alte riscuri',
    control: { ...shortText, notApplicable: true },
    help: 'medicina-muncii.alte-riscuri',
  },
  drivesCompanyVehicle: {
    label: 'Conduce mașina firmei',
    missing: 'conduce mașina firmei',
    control: yesNo,
    help: 'medicina-muncii.masina',
  },
  licenceCategory: {
    label: 'Categoria permisului',
    missing: 'categoria permisului',
    control: { kind: 'text', max: 40, placeholder: 'de exemplu, B' },
    help: 'medicina-muncii.permis',
  },
  drivesOnPremisesOnly: {
    label: 'Conduce utilaje numai în incintă',
    missing: 'conduce utilaje în incintă',
    control: yesNo,
    help: 'medicina-muncii.incinta',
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
    help: 'medicina-muncii.alimentar',
  },
  carriesWeapon: {
    label: 'Port-armă',
    missing: 'port-armă',
    control: yesNo,
    help: 'medicina-muncii.arma',
  },
  operations: {
    label: 'Operațiuni executate',
    missing: 'operațiunile executate',
    control: longText,
    help: 'medicina-muncii.operatiuni',
  },
  workSurfaces: {
    label: 'Suprafața de lucru',
    missing: 'suprafața de lucru',
    control: { kind: 'multi', options: optionsOf(workSurfaces, workSurfaceLabels) },
    help: 'medicina-muncii.suprafata',
  },
  workSettings: {
    label: 'Unde se lucrează',
    missing: 'unde se lucrează',
    control: {
      kind: 'multi',
      options: optionsOf(workSettings, workSettingLabels),
      none: 'niciunul din listă',
    },
    help: 'medicina-muncii.unde',
  },
  otherWorkSettings: {
    label: 'Alte precizări',
    missing: 'alte precizări despre locul de muncă',
    control: { ...shortText, notApplicable: true, placeholder: 'de exemplu, în spațiu închis' },
    help: 'medicina-muncii.precizari',
  },
  fieldTrips: {
    label: 'Deplasări pe teren',
    missing: 'deplasări pe teren',
    control: yesNo,
    help: 'medicina-muncii.teren',
  },
  fieldTripsDescription: {
    label: 'Ce deplasări',
    missing: 'ce deplasări',
    control: shortText,
    help: 'medicina-muncii.ce-deplasari',
  },
  physicalEffort: {
    label: 'Efort fizic',
    missing: 'efortul fizic',
    control: {
      kind: 'choice',
      options: optionsOf(physicalEfforts, physicalEffortLabels),
      phone: 'two-columns',
    },
    help: 'medicina-muncii.efort-fizic',
  },
  posture: {
    label: 'Poziția de lucru',
    missing: 'poziția de lucru',
    control: {
      kind: 'choice',
      options: optionsOf(workPostures, workPostureLabels),
      phone: 'two-columns',
    },
    help: 'medicina-muncii.pozitie',
  },
  forcedPostures: {
    label: 'Poziții forțate',
    missing: 'poziții forțate',
    control: yesNo,
    help: 'medicina-muncii.pozitii-fortate',
  },
  forcedPosturesDescription: {
    label: 'Ce poziții forțate',
    missing: 'ce poziții forțate',
    control: { ...shortText, placeholder: 'de exemplu, aplecat, în genunchi' },
    help: 'medicina-muncii.ce-pozitii',
  },
  professionalGestures: {
    label: 'Gesturi profesionale',
    missing: 'gesturile profesionale',
    control: shortText,
    help: 'medicina-muncii.gesturi',
  },
  overloads: {
    label: 'Suprasolicitări',
    missing: 'suprasolicitările',
    control: {
      kind: 'multi',
      options: optionsOf(workOverloads, workOverloadLabels),
      none: 'niciuna',
    },
    help: 'medicina-muncii.suprasolicitari',
  },
  forcedMovements: {
    label: 'Mișcări forțate',
    missing: 'mișcări forțate',
    control: yesNo,
    help: 'medicina-muncii.miscari-fortate',
  },
  repetitiveMovements: {
    label: 'Mișcări repetitive',
    missing: 'mișcări repetitive',
    control: yesNo,
    help: 'medicina-muncii.miscari-repetitive',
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
    help: 'medicina-muncii.zone',
  },
  handlingOperations: {
    label: 'Manipulare manuală',
    missing: 'manipularea manuală',
    control: {
      kind: 'multi',
      options: optionsOf(handlingOperations, handlingOperationLabels),
      none: 'niciuna',
    },
    help: 'medicina-muncii.manipulare',
  },
  handledLoads: {
    label: 'Ce se manipulează',
    missing: 'ce se manipulează',
    control: { ...shortText, placeholder: 'de exemplu, marfă ambalată, cutii' },
    help: 'medicina-muncii.ce-se-manipuleaza',
  },
  heaviestLoadKg: {
    label: 'Greutatea maximă manipulată',
    missing: 'greutatea maximă manipulată',
    control: { kind: 'number', unit: 'kg', min: 0.5, max: 1000 },
    help: 'medicina-muncii.greutate',
  },
  chemicalAgents: {
    label: 'Agenți chimici',
    missing: 'agenții chimici',
    control: { kind: 'agents', agent: 'chemical' },
    help: 'medicina-muncii.chimici',
  },
  biologicalAgents: {
    label: 'Agenți biologici',
    missing: 'agenții biologici',
    control: { kind: 'agents', agent: 'biological' },
    help: 'medicina-muncii.biologici',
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
    help: 'medicina-muncii.pulberi',
  },
  noise: {
    label: 'Zgomot',
    missing: 'zgomotul',
    control: exposure,
    help: 'medicina-muncii.zgomot',
  },
  impulsiveNoise: {
    label: 'Zgomot de impact',
    missing: 'zgomot de impact',
    control: yesNo,
    help: 'medicina-muncii.impact',
  },
  vibration: {
    label: 'Vibrații',
    missing: 'vibrațiile',
    control: exposure,
    help: 'medicina-muncii.vibratii',
  },
  vibrationZones: {
    label: 'Zonele expuse la vibrații',
    missing: 'zonele expuse la vibrații',
    control: { kind: 'multi', options: optionsOf(vibrationZones, vibrationZoneLabels) },
    help: 'medicina-muncii.zone-vibratii',
  },
  microclimate: {
    label: 'Microclimat',
    missing: 'microclimatul',
    control: {
      kind: 'choice',
      options: optionsOf(microclimates, microclimateLabels),
      phone: 'stacked',
    },
    help: 'medicina-muncii.microclimat',
  },
  temperatureVariations: {
    label: 'Variații repetate de temperatură',
    missing: 'variații repetate de temperatură',
    control: yesNo,
    help: 'medicina-muncii.variatii',
  },
  raisedPressure: {
    label: 'Presiune crescută',
    missing: 'presiune crescută',
    control: yesNo,
    help: 'medicina-muncii.presiune',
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
    help: 'medicina-muncii.neionizante',
  },
  nonIonizingRadiationKind: {
    label: 'Felul radiațiilor neionizante',
    missing: 'felul radiațiilor neionizante',
    control: { ...shortText, placeholder: 'de exemplu, ultraviolete' },
    help: 'medicina-muncii.fel-neionizante',
  },
  collectiveProtection: {
    label: 'Protecție colectivă',
    missing: 'protecție colectivă',
    control: { ...longText, notApplicable: true },
    help: 'medicina-muncii.colectiva',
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
    help: 'medicina-muncii.observatii',
  },
};

export const riskSheetGroups: readonly {
  key: RiskSheetSection;
  title: string;
  help: HelpTopic;
}[] = [
  { key: 'organization', title: 'Organizarea muncii', help: 'medicina-muncii.organizare' },
  { key: 'risks', title: 'Riscuri', help: 'medicina-muncii.riscuri' },
  { key: 'conditions', title: 'Condiții de muncă', help: 'medicina-muncii.conditii' },
  { key: 'space', title: 'Spațiul de lucru', help: 'medicina-muncii.spatiu' },
  { key: 'load', title: 'Efort și solicitări', help: 'medicina-muncii.efort' },
  { key: 'exposures', title: 'Expuneri', help: 'medicina-muncii.expuneri' },
  { key: 'protection', title: 'Protecție', help: 'medicina-muncii.protectie' },
];
