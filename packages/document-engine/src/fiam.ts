import { fiamCodeLists, fiamMaterialAgents, fiamOptionKey } from '@ssm-usor/contracts/fiam-codes';

export const fiamTypeKeys = {
  form: 'work_accident_fiam',
  annex: 'work_accident_fiam_annex',
} as const;

type DateParts = { d: string; m: string; y: string };
type County = { code: string; name: string };
type Caen = { division: string; group: string; class: string };

type Employer = {
  name: string;
  county: string;
  id: string;
  geo: string;
  city: string;
  postCode: string;
  street: string;
  no: string;
  block: string;
  stairs: string;
  floor: string;
  flat: string;
  sector: string;
  fax: string;
  intercom: string;
  phone: string;
  extension: string;
  email: string;
  parent: { name: string; id: string; county: string };
  headcount: string;
  primaryCaen: Caen;
  assignmentCaen: Caen;
  otherCaen: readonly Caen[];
  signedDate: string;
};

type VictimIdentity = { surname: string; givenName: string; cnp: string };
type Victim = VictimIdentity & {
  age: string;
  city: string;
  street: string;
  no: string;
  block: string;
  stairs: string;
  floor: string;
  flat: string;
  phone: string;
  county: string;
  workBookSeries: string;
  workBookNumber: string;
  insurance: string;
  children: string;
  otherDependents: string;
  disability: boolean;
  occupation: string;
  cor: string;
  shifts: string;
  workDays: string;
};

type IncapacityDates = { itmStart: DateParts; itmEnd: DateParts };
type Incapacity = {
  incapacityDays: string;
  hospitalDays: string;
  invalidityDecision: string;
  invalidityDate: string;
};

type Inspection = { verificationDate: string };

const commonSingleChoiceLists = {
  C1: 'employerType',
  C2: 'legalForm',
  C3: 'ownership',
  D5: 'enterpriseSize',
  I2: 'accidentType',
  I7: 'incapacityEnding',
  I8: 'invalidityGrade',
} as const;

const formSingleChoiceLists = {
  ...commonSingleChoiceLists,
  F8: 'employmentStatus',
  F9: 'maritalStatus',
  F11: 'citizenship',
  F12: 'sex',
  G3: 'shiftLength',
  I1: 'accidentScope',
  J1: 'injuryType',
  J2: 'bodyPart',
  K1: 'activityFrequency',
  K2: 'activityParticipation',
  K3: 'activityTraining',
  K14: 'workstation',
  K15: 'workEnvironment',
  K16: 'workingProcess',
  K17: 'physicalActivity',
  K19: 'deviation',
  K21: 'contact',
} as const;

const formMultipleChoiceLists = {
  D6: 'safetyOrganization',
  K5: 'rescue',
  K23a: 'workerCauses',
  K23b: 'equipmentCauses',
  K23c: 'taskCauses',
  K23d: 'environmentCauses',
} as const;

type Choices<Fields, Selection> = { readonly [Field in keyof Fields]?: Selection };
type AnnexChoices = Choices<typeof commonSingleChoiceLists, string>;
type FormChoices = Choices<typeof formSingleChoiceLists, string> &
  Choices<typeof formMultipleChoiceLists, readonly string[]>;

type FiamCommon = {
  branding: boolean;
  fiam: { number: string; year: string };
  employer: Employer;
};

export type FiamContext = FiamCommon & {
  choices: FormChoices;
  dates: IncapacityDates & { hire: DateParts; role: DateParts; post: DateParts; event: DateParts };
  case: Incapacity & {
    registerNumber: string;
    employerSeatItm: County;
    investigatorItmCode: string;
    investigatorItmName: string;
    reportNumber: string;
    reportDate: string;
    investigatingEmployer: string;
    labourInspection: boolean;
    place: string;
    weekday: string;
    hour: string;
    shiftHour: string;
    injured: string;
    deceased: string;
    ppeRequired: boolean;
    ppeUsed: boolean;
    preventedDanger: boolean;
    workAbroad: boolean;
    sports: boolean;
    organisedVisit: boolean;
    employmentTest: boolean;
    commuteAccident: boolean;
    roadAccident: boolean;
    assault: boolean;
    physicalAgent: string;
    deviationAgent: string;
    contactAgent: string;
    description: string;
  };
  host: { name: string; county: string; id: string };
  victim: Victim;
  preparer: { name: string; phone: string };
  employer: Employer & { head: string };
  inspection: Inspection & { inspector: string; approvingItm: string; approvalDate: string };
};

export type FiamAnnexContext = FiamCommon & {
  choices: AnnexChoices;
  dates: IncapacityDates & { event: DateParts };
  case: Incapacity & { employerSeatItm: County; registeringItm?: County };
  victim: VictimIdentity;
  inspection: Inspection;
};

function withCaenRows<WithCaen extends Pick<Employer, 'otherCaen'>>(employer: WithCaen) {
  const rows = [...employer.otherCaen];
  while (rows.length < 5) rows.push({ division: '', group: '', class: '' });
  return { ...employer, otherCaen: rows };
}

function checkboxes(
  fields: Readonly<Record<string, keyof typeof fiamCodeLists>>,
  choices: Readonly<Record<string, string | readonly string[] | undefined>>
) {
  return Object.fromEntries(
    Object.entries(fields).map(([field, list]) => {
      const chosen = choices[field];
      const selected = typeof chosen === 'string' ? [chosen] : (chosen ?? []);
      const keys = new Set(fiamCodeLists[list].map(fiamOptionKey));
      const unknown = selected.filter((key) => !keys.has(key));
      if (unknown.length > 0)
        throw new Error(`Unknown FIAM ${field} choice: ${unknown.join(', ')}`);
      return [
        field,
        Object.fromEntries(
          fiamCodeLists[list].map((option) => {
            const key = fiamOptionKey(option);
            return [`c${key}`, selected.includes(key)];
          })
        ),
      ];
    })
  );
}

const materialAgents = new Map(fiamMaterialAgents.map((agent) => [agent.rowId, agent]));

function printableAgent(rowId: string) {
  if (rowId === '') return { name: '', code: '' };
  const agent = materialAgents.get(rowId);
  if (!agent) throw new Error(`Unknown FIAM material agent: ${rowId}`);
  return { name: agent.label, code: agent.code };
}

export function buildFiamData({ choices, employer, case: accident, ...context }: FiamContext) {
  return {
    ...context,
    case: {
      ...accident,
      physicalAgent: printableAgent(accident.physicalAgent),
      deviationAgent: printableAgent(accident.deviationAgent),
      contactAgent: printableAgent(accident.contactAgent),
    },
    employer: withCaenRows(employer),
    checks: checkboxes({ ...formSingleChoiceLists, ...formMultipleChoiceLists }, choices),
  };
}

export function buildFiamAnnexData({
  choices,
  employer,
  case: accident,
  ...context
}: FiamAnnexContext) {
  return {
    ...context,
    case: {
      ...accident,
      registeringItm: accident.registeringItm ?? accident.employerSeatItm,
    },
    employer: withCaenRows(employer),
    checks: checkboxes(commonSingleChoiceLists, choices),
  };
}
