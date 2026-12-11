import {
  emptyRiskSheetAnswers,
  type RiskSheetAnswers,
  riskSheetWorkKindAnswers,
  type WorkplaceRiskSheetAnswers,
} from '@ssm-usor/contracts';

import {
  buildRiskFactorSheet,
  type PrintedRiskFactorSheets,
  type RiskFactorSheetFacts,
  type RiskFactorSheetWorkplace,
} from '../src/risk-factor-sheets';

export const workplaceAnswers: WorkplaceRiskSheetAnswers = {
  sanitaryFacilities: ['washbasin', 'toilet', 'rest_area'],
  otherSanitaryFacilities: null,
  sufficientLighting: true,
  lightingKind: 'mixed',
  roomSizeVaries: false,
  roomLengthM: 6.5,
  roomWidthM: 4,
  roomHeightM: 2.8,
};

export const office: RiskFactorSheetWorkplace = {
  label: 'Sediu social',
  mobile: false,
  answers: workplaceAnswers,
};

export const workshop: RiskFactorSheetWorkplace = {
  label: 'Punct de lucru „Atelier”',
  mobile: false,
  answers: {
    ...workplaceAnswers,
    sanitaryFacilities: ['changing_room', 'washbasin', 'toilet', 'shower', 'dining_room'],
    otherSanitaryFacilities: 'punct de prim ajutor',
    roomSizeVaries: true,
    roomLengthM: null,
    roomWidthM: null,
    roomHeightM: null,
  },
};

export const site: RiskFactorSheetWorkplace = {
  label: 'Șantier „Ansamblul rezidențial Nord”',
  mobile: true,
  answers: {
    ...workshop.answers,
    sanitaryFacilities: ['toilet'],
    otherSanitaryFacilities: null,
    roomSizeVaries: null,
    lightingKind: 'natural',
  },
};

export const officeAnswers: RiskSheetAnswers = {
  ...emptyRiskSheetAnswers,
  ...riskSheetWorkKindAnswers.office.answers,
  collectiveProtection: 'instalație electrică cu împământare și protecție diferențială',
};

/** Every follow-up question asked and answered, and every box the form has a reason to tick. */
export const constructionAnswers: RiskSheetAnswers = {
  ...emptyRiskSheetAnswers,
  ...riskSheetWorkKindAnswers.construction.answers,
  department: 'Execuție lucrări',
  nightShift: true,
  shifts: 2,
  drivesCompanyVehicle: true,
  licenceCategory: 'B, C',
  drivesOnPremisesOnly: true,
  workConditions: 'particular',
  overloads: ['auditory', 'mental', 'other'],
  heaviestLoadKg: 32.5,
  chemicalAgents: [
    {
      name: 'ciment, var, adezivi',
      exposure: 'not_measured',
      veryDangerous: false,
      carcinogenic: false,
      absorbedThroughSkin: false,
    },
    {
      name: 'diluant pentru vopsele (toluen, xilen)',
      exposure: 'below_limit',
      veryDangerous: false,
      carcinogenic: false,
      absorbedThroughSkin: true,
    },
  ],
  biologicalAgents: [{ name: 'Clostridium tetani', group: 2 }],
  carcinogens: 'pulberi cu conținut de siliciu cristalin respirabil',
  dusts: [
    { name: 'praf de ciment și de materiale de construcții', exposure: 'not_measured' },
    { name: 'siliciu cristalin respirabil', exposure: 'above_limit' },
  ],
  noise: 'above_limit',
  raisedPressure: false,
  nonIonizingRadiation: true,
  nonIonizingRadiationKind: 'ultraviolete, la expunerea la soare și la sudură',
  collectiveProtection:
    'schele cu balustrade și plase de protecție, sprijinirea malurilor, semnalizarea zonelor de lucru, stropirea suprafețelor care degajă praf',
  workClothes: 'salopetă, vestă reflectorizantă, tricou de lucru',
  remarks: 'Lucrările la înălțime se execută numai pe baza permisului de lucru.',
};

const officePost: RiskFactorSheetFacts = {
  position: {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Manager magazin',
    workZone: 'Birou',
  },
  answers: officeAnswers,
  workplaces: [office],
  workplaceIds: [],
  equipment: [],
};

const constructionPost: RiskFactorSheetFacts = {
  position: { id: '00000000-0000-4000-8000-000000000002', name: 'Sudor', workZone: null },
  answers: constructionAnswers,
  workplaces: [workshop, site],
  workplaceIds: [],
  equipment: [
    'Cască de protecție',
    'Mască de sudură',
    'Mănuși de protecție împotriva riscurilor mecanice',
    'Încălțăminte de securitate S3',
    'Ham de siguranță cu absorbitor de energie',
    'Semimască filtrantă FFP3',
  ],
};

const driverPost: RiskFactorSheetFacts = {
  position: {
    id: '00000000-0000-4000-8000-000000000003',
    name: 'Conducător auto transport rutier de mărfuri',
    workZone: 'Autovehiculul din dotare, traseele stabilite',
  },
  answers: {
    ...emptyRiskSheetAnswers,
    ...riskSheetWorkKindAnswers.driver.answers,
    licenceCategory: 'B, C, CE',
    collectiveProtection: 'centuri de siguranță, sistem de frânare asistată',
    workClothes: 'nu este cazul',
  },
  workplaces: [office],
  workplaceIds: [],
  equipment: ['Vestă reflectorizantă', 'Mănuși de protecție'],
};

const unit = {
  address: 'București, Sector 1, Str. Doctor Iacob Felix nr. 72, et. 3',
  phone: '0721 000 000',
};

const sheetsOf = (posts: RiskFactorSheetFacts[]): PrintedRiskFactorSheets => ({
  unit,
  sheets: posts.map(buildRiskFactorSheet),
});

export const officeSheets = sheetsOf([officePost]);
export const constructionSheets = sheetsOf([constructionPost]);
export const severalSheets = sheetsOf([officePost, constructionPost, driverPost]);
