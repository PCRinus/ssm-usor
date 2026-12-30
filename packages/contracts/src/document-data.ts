import { z } from 'zod';

import { nullableCountyCodeSchema } from './counties';
import { isValidCuiInput } from './cui';
import { portalAccessStates } from './employee-constants';
import { fireExtinguisherNormSchema, workplaceKindSchema } from './fire-safety';
import { isValidIban } from './iban';
import { sentTogether, somethingSent } from './partial-update';
import { samePerson } from './person-names';
import { workplaceRiskSheetAnswersSchema } from './risk-factor-sheets';
import { countOf } from './romanian';

// Every field is optional while it is being filled in; generating a document is what
// requires them.

const optionalText = (min: number, max: number) => z.string().trim().min(min).max(max).nullish();

export const postalCodeSchema = z.string().regex(/^[0-9]{6}$/, 'A postal code has six digits.');

/** What documents and contracts print about the provider as a company. Owners write it. */
export const organizationCompanyDetailsSchema = z.object({
  legalName: z.string().nullable(),
  cui: z.string().nullable(),
  // Decides the sentence about VAT beside the prices of a contract.
  vatPayer: z.boolean(),
  tradeRegisterNumber: z.string().nullable(),
  tradeRegisterDate: z.iso.date().nullable(),
  countyCode: nullableCountyCodeSchema,
  locality: z.string().nullable(),
  addressLine: z.string().nullable(),
  postalCode: z.string().nullable(),
  phone: z.string().nullable(),
  // The address the semi-annual report prints (ADR 051); invoices go to the billing address.
  email: z.string().nullable(),
  legalRepresentativeName: z.string().nullable(),
  legalRepresentativeRole: z.string().nullable(),
  // Without spaces; `formatIban` prints it.
  iban: z.string().nullable(),
  bankName: z.string().nullable(),
});

export type OrganizationCompanyDetails = z.infer<typeof organizationCompanyDetailsSchema>;

export const organizationCompanyDetailsResponseSchema = z.object({
  companyDetails: organizationCompanyDetailsSchema,
});

export type OrganizationCompanyDetailsResponse = z.infer<
  typeof organizationCompanyDetailsResponseSchema
>;

// Replaces all of them: a field left out or null is cleared, and `vatPayer` left out is false.
export const updateOrganizationCompanyDetailsRequestSchema = z.object({
  legalName: optionalText(2, 200),
  cui: z
    .string()
    .trim()
    .min(2)
    .max(16)
    .refine(isValidCuiInput, { message: 'Invalid CUI (format or control digit).' })
    .nullish(),
  vatPayer: z.boolean().default(false),
  tradeRegisterNumber: optionalText(1, 40),
  tradeRegisterDate: z.iso.date().nullish(),
  countyCode: nullableCountyCodeSchema.optional(),
  locality: optionalText(1, 120),
  addressLine: optionalText(1, 240),
  postalCode: postalCodeSchema.nullish(),
  phone: optionalText(5, 20),
  email: z.email().max(254).nullish(),
  legalRepresentativeName: optionalText(2, 160),
  legalRepresentativeRole: optionalText(2, 80),
  iban: z
    .string()
    .trim()
    .max(42)
    .refine(isValidIban, { message: 'Invalid IBAN (format or check digits).' })
    .nullish(),
  bankName: optionalText(2, 120),
});

export type UpdateOrganizationCompanyDetailsRequest = z.infer<
  typeof updateOrganizationCompanyDetailsRequestSchema
>;

/**
 * The certificate of authorization, the fire-safety technician, the fire-safety authorization
 * (Legea 307/2006 art. 12^2), the risk evaluator (ADR 015, amendment of 2026-10-22) and the head
 * of the external service (ADR 051). Owners write them.
 */
export const organizationAuthorizationsSchema = z.object({
  authorizationCertificateNumber: z.string().nullable(),
  authorizationCertificateDate: z.iso.date().nullable(),
  authorizationCertificateIssuer: z.string().nullable(),
  fireSafetyTechnicianName: z.string().nullable(),
  fireSafetyTechnicianCertificate: z.string().nullable(),
  fireSafetyAuthorization: z.string().nullable(),
  riskEvaluatorName: z.string().nullable(),
  riskEvaluatorTitle: z.string().nullable(),
  riskEvaluatorCertificate: z.string().nullable(),
  headOfServiceName: z.string().nullable(),
  // The member the head of the service is, so they can sign in the app; null for someone who
  // does not use it. Cleared when they leave the organization; the name stays.
  headOfServiceUserId: z.uuid().nullable(),
});

export type OrganizationAuthorizations = z.infer<typeof organizationAuthorizationsSchema>;

export const organizationAuthorizationsResponseSchema = z.object({
  authorizations: organizationAuthorizationsSchema,
});

export type OrganizationAuthorizationsResponse = z.infer<
  typeof organizationAuthorizationsResponseSchema
>;

// Replaces all of them: a field left out or null is cleared.
export const updateOrganizationAuthorizationsRequestSchema = z
  .object({
    authorizationCertificateNumber: optionalText(1, 40),
    authorizationCertificateDate: z.iso.date().nullish(),
    authorizationCertificateIssuer: optionalText(2, 200),
    fireSafetyTechnicianName: optionalText(2, 160),
    fireSafetyTechnicianCertificate: optionalText(1, 80),
    fireSafetyAuthorization: optionalText(2, 200),
    riskEvaluatorName: optionalText(2, 160),
    riskEvaluatorTitle: optionalText(2, 160),
    riskEvaluatorCertificate: optionalText(1, 80),
    headOfServiceName: optionalText(2, 160),
    headOfServiceUserId: z.uuid().nullish(),
  })
  .refine(
    ({ headOfServiceName, headOfServiceUserId }) => !headOfServiceUserId || headOfServiceName,
    {
      path: ['headOfServiceName'],
      message: 'The head of the service linked to a member still needs the name the report prints.',
    }
  )
  .superRefine(({ riskEvaluatorName, riskEvaluatorTitle }, context) => {
    // The documents print the two together, so one without the other would fall back silently.
    if (Boolean(riskEvaluatorName) === Boolean(riskEvaluatorTitle)) return;
    context.addIssue({
      code: 'custom',
      path: [riskEvaluatorName ? 'riskEvaluatorTitle' : 'riskEvaluatorName'],
      message: 'The risk evaluator needs both a name and a title.',
    });
  });

export type UpdateOrganizationAuthorizationsRequest = z.infer<
  typeof updateOrganizationAuthorizationsRequestSchema
>;

// H.G. 1425/2006 art. 80¹ sets one hour as the minimum; the SSM contact confirmed these (issues #81, #307).
export const periodicTrainingMinutesOptions = [60, 90, 120] as const;

/** "1 oră", "1 oră și 30 de minute", "2 ore": as the first decision prints it. */
export function formatTrainingDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hoursText = hours === 1 ? '1 oră' : `${hours} ore`;
  return rest === 0 ? hoursText : `${hoursText} și ${countOf(rest, 'minut', 'minute')}`;
}

/** Mirrors the intervals H.G. 1425/2006 art. 96 allows and the database checks. */
const trainingScheduleFields = {
  // Not z.literal([...]): the OpenAPI generator keeps only the first value of the list.
  periodicTrainingMinutes: z
    .int()
    .refine((minutes) => (periodicTrainingMinutesOptions as readonly number[]).includes(minutes)),
  administrativeTrainingIntervalMonths: z.int().min(1).max(12),
  workerTrainingIntervalMonths: z.int().min(1).max(6),
  trainingFirstMonth: z.int().min(1).max(12),
  trainingDayFrom: z.int().min(1).max(31),
  trainingDayTo: z.int().min(1).max(31),
};

/** The employee the legal representative also is, as the picker shows them. */
export const legalRepresentativeEmployeeSchema = z.object({
  id: z.uuid(),
  lastName: z.string(),
  firstName: z.string(),
  jobTitle: z.string(),
});

export type LegalRepresentativeEmployee = z.infer<typeof legalRepresentativeEmployeeSchema>;

export const clientDocumentDetailsSchema = z.object({
  // Also asked when the client is created; this is where it is corrected or filled in later.
  legalRepresentativeName: z.string().nullable(),
  legalRepresentativeRole: z.string().nullable(),
  // Null for a representative who is not on the employee list, which most are.
  legalRepresentativeEmployeeId: z.uuid().nullable(),
  legalRepresentativeEmployee: legalRepresentativeEmployeeSchema.nullable(),
  periodicTrainingMinutes: trainingScheduleFields.periodicTrainingMinutes.nullable(),
  administrativeTrainingIntervalMonths:
    trainingScheduleFields.administrativeTrainingIntervalMonths.nullable(),
  administrativeTrainingNotApplicable: z.boolean(),
  workerTrainingIntervalMonths: trainingScheduleFields.workerTrainingIntervalMonths.nullable(),
  workerTrainingNotApplicable: z.boolean(),
  trainingFirstMonth: trainingScheduleFields.trainingFirstMonth.nullable(),
  trainingDayFrom: trainingScheduleFields.trainingDayFrom.nullable(),
  trainingDayTo: trainingScheduleFields.trainingDayTo.nullable(),
});

export type ClientDocumentDetails = z.infer<typeof clientDocumentDetailsSchema>;

export const clientDocumentDetailsResponseSchema = z.object({
  documentDetails: clientDocumentDetailsSchema,
});

export type ClientDocumentDetailsResponse = z.infer<typeof clientDocumentDetailsResponseSchema>;

// A field left out stays as saved, and null clears it (ADR 044).
export const updateClientDocumentDetailsRequestSchema = z
  .object({
    legalRepresentativeName: optionalText(2, 160),
    legalRepresentativeRole: optionalText(2, 80),
    legalRepresentativeEmployeeId: z.uuid().nullish(),
    periodicTrainingMinutes: trainingScheduleFields.periodicTrainingMinutes.nullish(),
    administrativeTrainingIntervalMonths:
      trainingScheduleFields.administrativeTrainingIntervalMonths.nullish(),
    administrativeTrainingNotApplicable: z.boolean().optional(),
    workerTrainingIntervalMonths: trainingScheduleFields.workerTrainingIntervalMonths.nullish(),
    workerTrainingNotApplicable: z.boolean().optional(),
    trainingFirstMonth: trainingScheduleFields.trainingFirstMonth.nullish(),
    trainingDayFrom: trainingScheduleFields.trainingDayFrom.nullish(),
    trainingDayTo: trainingScheduleFields.trainingDayTo.nullish(),
  })
  .refine(somethingSent, { message: 'Send at least one field.' })
  .refine(sentTogether('trainingDayFrom', 'trainingDayTo'), {
    path: ['trainingDayTo'],
    message: 'The first and the last day are sent together.',
  })
  .refine(
    sentTogether('administrativeTrainingIntervalMonths', 'administrativeTrainingNotApplicable'),
    {
      path: ['administrativeTrainingNotApplicable'],
      message: "A category's interval and its not-applicable choice are sent together.",
    }
  )
  .refine(sentTogether('workerTrainingIntervalMonths', 'workerTrainingNotApplicable'), {
    path: ['workerTrainingNotApplicable'],
    message: "A category's interval and its not-applicable choice are sent together.",
  })
  .refine(
    (value) =>
      value.trainingDayFrom == null ||
      value.trainingDayTo == null ||
      value.trainingDayFrom <= value.trainingDayTo,
    { path: ['trainingDayTo'], message: 'The last day cannot precede the first.' }
  )
  .refine(
    (value) =>
      !value.administrativeTrainingNotApplicable ||
      value.administrativeTrainingIntervalMonths == null,
    {
      path: ['administrativeTrainingIntervalMonths'],
      message: 'An excluded category cannot have a training interval.',
    }
  )
  .refine(
    (value) => !value.workerTrainingNotApplicable || value.workerTrainingIntervalMonths == null,
    {
      path: ['workerTrainingIntervalMonths'],
      message: 'An excluded category cannot have a training interval.',
    }
  );

export type UpdateClientDocumentDetailsRequest = z.infer<
  typeof updateClientDocumentDetailsRequestSchema
>;

export const workplaceSchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  name: z.string(),
  isRegisteredOffice: z.boolean(),
  // False for a registered office that is only an address: the fire-safety set leaves it out
  // and keeps its SU data unprinted (ADR 041). Always true on a point of work.
  officeHasActivity: z.boolean(),
  countyCode: nullableCountyCodeSchema,
  locality: z.string().nullable(),
  addressLine: z.string().nullable(),
  activity: z.string().nullable(),
  kind: workplaceKindSchema,
  // Kept when the workplace becomes a mobile site, which neither prints nor asks for them.
  floorAreaM2: z.int().nullable(),
  extinguisherNorm: fireExtinguisherNormSchema.nullable(),
  assemblyPoint: z.string().nullable(),
  combustibleMaterials: z.string().nullable(),
  ignitionSources: z.string().nullable(),
  fireRiskEquipment: z.string().nullable(),
  specificMeasures: z.string().nullable(),
  ...workplaceRiskSheetAnswersSchema.shape,
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type Workplace = z.infer<typeof workplaceSchema>;

export const workplaceResponseSchema = z.object({ workplace: workplaceSchema });

export type WorkplaceResponse = z.infer<typeof workplaceResponseSchema>;

// Each count is the total of the client's workers list filtered by that workplace, or by
// `noWorkplace` for the unassigned one.
export const workplaceListItemSchema = workplaceSchema.extend({
  currentEmployeeCount: z.int().min(0),
});

export type WorkplaceListItem = z.infer<typeof workplaceListItemSchema>;

// A client has a handful of workplaces, so the list is not paginated.
export const workplaceListResponseSchema = z.object({
  items: z.array(workplaceListItemSchema),
  unassignedEmployeeCount: z.int().min(0),
});

export type WorkplaceListResponse = z.infer<typeof workplaceListResponseSchema>;

export const workplaceRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    isRegisteredOffice: z.boolean().default(false),
    officeHasActivity: z.boolean().default(true),
    countyCode: nullableCountyCodeSchema.optional(),
    locality: optionalText(1, 120),
    addressLine: optionalText(1, 240),
    activity: optionalText(2, 160),
    kind: workplaceKindSchema.default('fixed_space'),
    floorAreaM2: z.int().min(1).max(1_000_000).nullish(),
    extinguisherNorm: fireExtinguisherNormSchema.nullish(),
    assemblyPoint: optionalText(2, 240),
    combustibleMaterials: optionalText(2, 600),
    ignitionSources: optionalText(2, 600),
    fireRiskEquipment: optionalText(2, 600),
    specificMeasures: optionalText(2, 600),
    // Unlike the rest of the body, one left out stays as saved; null clears it.
    ...workplaceRiskSheetAnswersSchema.partial().shape,
  })
  .refine((workplace) => workplace.officeHasActivity || workplace.isRegisteredOffice, {
    message: 'Only the registered office can have no activity.',
    path: ['officeHasActivity'],
  });

export type WorkplaceRequest = z.infer<typeof workplaceRequestSchema>;

/** Mirrors the `responsible_person_role` enum in the database. */
export const responsiblePersonRoles = [
  'workplace_manager',
  'first_aid',
  'risk_evaluation_team',
  'imminent_danger',
  'workers_representative',
  'fire_safety_coordinator',
  'fire_intervention_leader',
] as const;

export const responsiblePersonRoleSchema = z.enum(responsiblePersonRoles);

export type ResponsiblePersonRole = z.infer<typeof responsiblePersonRoleSchema>;

export const responsiblePersonRoleLabels: Record<ResponsiblePersonRole, string> = {
  workplace_manager: 'Conducător al locului de muncă',
  first_aid: 'Prim ajutor',
  risk_evaluation_team: 'Echipa de evaluare a riscurilor',
  imminent_danger: 'Pericol grav și iminent',
  workers_representative: 'Reprezentantul lucrătorilor',
  fire_safety_coordinator: 'Coordonator privind apărarea împotriva incendiilor',
  fire_intervention_leader: 'Șef echipă de primă intervenție',
};

/** A person the client designates by decision. One person often holds every role. */
export const responsiblePersonSchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  // Set when the person is one of the client's employees; the administrator often is not.
  employeeId: z.uuid().nullable(),
  fullName: z.string(),
  // As the decisions print it: copied when the person was chosen and kept until someone
  // changes it here, because a decision is a legal act (ADR 006).
  jobTitle: z.string(),
  // The employee's contract title today, which the copy above may no longer match. Null for
  // someone who is not an employee.
  employeeJobTitle: z.string().nullable(),
  // The linked employee is active and not archived; false for someone who is not an employee.
  currentEmployee: z.boolean(),
  roles: z.array(responsiblePersonRoleSchema).min(1),
  // Null: every workplace of the client.
  workplaceId: z.uuid().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type ResponsiblePerson = z.infer<typeof responsiblePersonSchema>;

export const responsiblePersonResponseSchema = z.object({
  responsiblePerson: responsiblePersonSchema,
});

export type ResponsiblePersonResponse = z.infer<typeof responsiblePersonResponseSchema>;

export const responsiblePersonListItemSchema = responsiblePersonSchema.extend({
  // The linked employee's standing on the portal; null for someone who is not an employee.
  portal: z.enum(portalAccessStates).nullable(),
});

export const responsiblePersonListResponseSchema = z.object({
  items: z.array(responsiblePersonListItemSchema),
});

export type ResponsiblePersonListResponse = z.infer<typeof responsiblePersonListResponseSchema>;

export const responsiblePersonRequestSchema = z
  .object({
    employeeId: z.uuid().nullish(),
    workplaceId: z.uuid().nullish(),
    fullName: z.string().trim().min(2).max(160),
    jobTitle: z.string().trim().min(2).max(160),
    roles: z
      .array(responsiblePersonRoleSchema)
      .min(1)
      .max(responsiblePersonRoles.length)
      .refine((roles) => new Set(roles).size === roles.length, {
        message: 'A role appears twice.',
      }),
  })
  .refine((person) => !person.roles.includes('workers_representative') || person.employeeId, {
    message: "A workers' representative is one of the client's employees.",
    path: ['employeeId'],
  });

export type ResponsiblePersonRequest = z.infer<typeof responsiblePersonRequestSchema>;

// Reasons of a 409 that the app words itself (ADR 041). With `officeHasEmployees` the
// response carries `employeeCount`.
export const workplaceConflictReasons = {
  officeNeedsWorkplace: 'office_needs_workplace',
  officeHasEmployees: 'office_has_employees',
} as const;

// Reasons of a 409 that the app words itself.
export const responsiblePersonConflictReasons = {
  workersRepresentativeIsLegalRepresentative: 'workers_representative_is_legal_representative',
} as const;

/**
 * The months of the year with a periodic training, in calendar order: the first month, then
 * every `interval` months around the year, for twelve months. February every 3 months gives
 * 2, 5, 8, 11; November every 6 months gives 5, 11.
 */
export function trainingMonths(firstMonth: number, intervalMonths: number): number[] {
  const months: number[] = [];
  for (let offset = 0; offset < 12; offset += intervalMonths) {
    months.push(((firstMonth - 1 + offset) % 12) + 1);
  }
  return months.sort((a, b) => a - b);
}

// The schedule holds for any year, so February counts 28 days.
const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/**
 * The first training day every one of the given months has: a schedule on 29–31 gives 28 as soon as
 * one of them is February, where no day of 29–31 exists.
 */
export const trainingDayInEvery = (day: number, months: readonly number[]) =>
  Math.min(day, ...months.map((month) => daysInMonth[month - 1]!));

export type PersonRef = { employeeId: string | null; fullName: string };

export type LegalRepresentativeRef = { employeeId: string | null; fullName: string | null };

/**
 * Whether a person is the client's legal representative. An employee is, exactly when they are
 * the one linked; someone not on the employee list is told by name, as before the link existed.
 */
export function isLegalRepresentative(
  person: PersonRef,
  legalRepresentative: LegalRepresentativeRef
): boolean {
  if (person.employeeId && legalRepresentative.employeeId) {
    return person.employeeId === legalRepresentative.employeeId;
  }
  const name = legalRepresentative.fullName?.trim();
  return Boolean(name) && samePerson(person.fullName, name!);
}

// H.G. 1425/2006 art. 53 alin. (2), and art. 60 alin. (3) from 101 workers.
const workersRepresentativeBands = [
  { from: 4001, representatives: 8 },
  { from: 3001, representatives: 7 },
  { from: 2001, representatives: 6 },
  { from: 1001, representatives: 5 },
  { from: 501, representatives: 4 },
  { from: 101, representatives: 3 },
  { from: 50, representatives: 2 },
  { from: 10, representatives: 1 },
] as const;

/** The fewest workers' representatives a client needs for its current employees (ADR 010). */
export function requiredWorkersRepresentatives(currentEmployees: number): number {
  return (
    workersRepresentativeBands.find(({ from }) => currentEmployees >= from)?.representatives ?? 0
  );
}

const representativeWords = ['un', 'doi', 'trei', 'patru', 'cinci', 'șase', 'șapte', 'opt'];

export function workersRepresentativesCount(count: number) {
  const word = representativeWords[count - 1] ?? String(count);
  return count === 1 ? `${word} reprezentant` : `${word} reprezentanți`;
}

const representativeOrdinals = [
  'primul',
  'al doilea',
  'al treilea',
  'al patrulea',
  'al cincilea',
  'al șaselea',
  'al șaptelea',
  'al optulea',
];

export function workersRepresentativeOrdinal(position: number) {
  return representativeOrdinals[position - 1] ?? `al ${position}-lea`;
}
