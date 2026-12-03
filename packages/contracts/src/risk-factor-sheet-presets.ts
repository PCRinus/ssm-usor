import {
  notApplicableAnswer,
  type RiskSheetAnswers,
  type RiskSheetQuestion,
  riskSheetSections,
} from './risk-factor-sheets';

export const riskSheetPresetKeys = [
  'office',
  'retail',
  'warehouse',
  'driver',
  'cleaning',
  'construction',
] as const;

export type RiskSheetPresetKey = (typeof riskSheetPresetKeys)[number];

interface RiskSheetPreset {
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
 * A preset leaves out what only the client knows (the heaviest load, the licence category, the
 * protection really in place), so those stay gaps instead of guesses on a legal form (ADR 048).
 */
export const riskSheetPresets: Record<RiskSheetPresetKey, RiskSheetPreset> = {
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

const presetQuestions = new Set(
  Object.values(riskSheetPresets).flatMap(({ answers }) => Object.keys(answers))
);

/**
 * The whole preset as an update. It clears what another preset answers and this one leaves to the
 * client: a post first taken for an office must not keep the office's "no carcinogens".
 */
export function riskSheetPresetUpdate(key: RiskSheetPresetKey): Partial<RiskSheetAnswers> {
  return {
    ...Object.fromEntries([...presetQuestions].map((question) => [question, null])),
    ...riskSheetPresets[key].answers,
  };
}

export function riskSheetLoadPreset(key: RiskSheetPresetKey): Partial<RiskSheetAnswers> {
  const loadQuestions: readonly RiskSheetQuestion[] = riskSheetSections.load;
  return Object.fromEntries(
    Object.entries(riskSheetPresets[key].answers).filter(([question]) =>
      loadQuestions.includes(question as RiskSheetQuestion)
    )
  );
}
