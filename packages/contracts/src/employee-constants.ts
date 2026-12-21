import { minutesRange } from './training-constants';

// The lengths an employee's text takes, which an import's values are checked against too.
/** 0 says the worker does not commute; a training's duration starts at 1 (`minutesRange`). */
export const commuteMinutesRange = { min: 0, max: minutesRange.max } as const;

export const inCommuteMinutesRange = (value: unknown) =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= commuteMinutesRange.min &&
  value <= commuteMinutesRange.max;

export const employeeTextLimits = {
  lastName: [1, 100],
  firstName: [1, 100],
  employeeNumber: [1, 40],
  birthPlace: [1, 160],
  homeAddress: [1, 240],
  residenceAddress: [1, 240],
  education: [1, 160],
  qualification: [1, 160],
  jobTitle: [2, 160],
  commuteRoute: [1, 1000],
} as const satisfies Record<string, readonly [number, number]>;

// Reasons of a 409 that the app words itself.
export const employeeConflictReasons = {
  cnpTaken: 'employee_cnp_taken',
  numberTaken: 'employee_number_taken',
} as const;

// Absences will be dated events, not a status.
export const employeeStatuses = ['active', 'terminated'] as const;
export type EmployeeStatus = (typeof employeeStatuses)[number];

export const bloodGroups = ['0(I)', 'A(II)', 'B(III)', 'AB(IV)'] as const;
export type BloodGroup = (typeof bloodGroups)[number];

export const rhFactors = ['+', '-'] as const;
export type RhFactor = (typeof rhFactors)[number];

// Without a status the list returns current employees. "name" orders by last name then
// first name.
export const employeeSortKeys = [
  'name',
  'jobTitle',
  'jobPosition',
  'hiredAt',
  'terminatedAt',
  'ssmTraining',
  'suTraining',
  'portal',
] as const;
export type EmployeeSortKey = (typeof employeeSortKeys)[number];

export const organizationEmployeeSortKeys = [
  'name',
  'client',
  'jobPosition',
  'hiredAt',
  'terminatedAt',
  'ssmTraining',
  'suTraining',
] as const;
export type OrganizationEmployeeSortKey = (typeof organizationEmployeeSortKeys)[number];

// "toTrain" is the clients list's "de instruit", untrained or overdue in either domain, and
// "trainingDue" its "scadente", due within 30 days in either domain.
export const employeeAttentionFilters = [
  'signaturesPending',
  'noPhone',
  'noEmail',
  'toTrain',
  'trainingDue',
] as const;
export type EmployeeAttentionFilter = (typeof employeeAttentionFilters)[number];

// An employee's standing on the portal (ADR 022), in the order the Portal tab sorts it.
// "expired": an invitation neither accepted nor revoked past its 30 days. "revoked": the latest
// access or invitation was revoked and nothing newer is pending.
export const portalAccessStates = ['active', 'invited', 'expired', 'none', 'revoked'] as const;
export type PortalAccessState = (typeof portalAccessStates)[number];

// Stands for the employees with no workplace, beside workplace ids in the same filter.
export const noWorkplace = 'none';

export function formatEmployeeName(employee: { lastName: string; firstName: string }) {
  return `${employee.lastName} ${employee.firstName}`;
}
