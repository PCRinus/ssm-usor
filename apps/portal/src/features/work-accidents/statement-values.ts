import type { StatementWorkerField } from '@ssm-usor/contracts';

import type { PortalStatementDraft, PortalStatementResponseStatement } from '@/api/generated/api';

export type PortalStatement = PortalStatementResponseStatement;
export type IdDocumentType = 'ci' | 'passport' | 'residence_permit';

export type StatementValues = {
  statementText: string;
  parentOne: string;
  parentTwo: string;
  idType: IdDocumentType;
  idSeries: string;
  idNumber: string;
  idIssuer: string;
  idIssuedOn: string;
  missing: Partial<Record<StatementWorkerField, string>>;
};

export const workerFields: StatementWorkerField[] = [
  'cnp',
  'birthDate',
  'birthPlace',
  'homeAddress',
  'profession',
];

export const missingFieldsOf = (statement: PortalStatement) =>
  workerFields.filter((field) => statement.declarant[field] === null);

export function valuesOf(statement: PortalStatement): StatementValues {
  const { draft } = statement;
  const kept = (draft.missingWorkerFields ?? {}) as Partial<Record<StatementWorkerField, string>>;
  return {
    statementText: draft.statementText ?? '',
    parentOne: draft.parentOneFirstName ?? '',
    parentTwo: draft.parentTwoFirstName ?? '',
    idType: draft.idDocumentType ?? 'ci',
    idSeries: draft.idDocumentSeries ?? '',
    idNumber: draft.idDocumentNumber ?? '',
    idIssuer: draft.idDocumentIssuer ?? '',
    idIssuedOn: draft.idDocumentIssuedOn ?? '',
    missing: Object.fromEntries(
      missingFieldsOf(statement).map((field) => [field, kept[field] ?? ''])
    ),
  };
}

const orNull = (value: string) => (value.trim() === '' ? null : value.trim());

export const cnpPattern = /^\d{13}$/;

// The API refuses a malformed CNP, which would lose the whole draft, so it waits until it is whole.
function keptWorkerFields(missing: StatementValues['missing']) {
  return Object.fromEntries(
    Object.entries(missing).flatMap(([field, value]) => {
      const trimmed = value?.trim() ?? '';
      if (trimmed === '') return [];
      if (field === 'cnp' && !cnpPattern.test(trimmed)) return [];
      return [[field, trimmed]];
    })
  );
}

export function draftOf(values: StatementValues): PortalStatementDraft {
  const ci = values.idType === 'ci';
  return {
    parentOneFirstName: orNull(values.parentOne),
    parentTwoFirstName: orNull(values.parentTwo),
    idDocumentType: values.idType,
    idDocumentSeries: ci ? orNull(values.idSeries) : null,
    idDocumentNumber: orNull(values.idNumber),
    idDocumentIssuer: orNull(values.idIssuer),
    idDocumentIssuedOn: orNull(values.idIssuedOn),
    missingWorkerFields: keptWorkerFields(values.missing),
    statementText: orNull(values.statementText),
  };
}

export type StatementProblem = 'text' | 'idNumber' | 'cnp' | 'confirm';

export function problemsOf(values: StatementValues, confirmed: boolean): StatementProblem[] {
  const problems: StatementProblem[] = [];
  if (values.statementText.trim() === '') problems.push('text');
  if (values.idNumber.trim() === '') problems.push('idNumber');
  const cnp = values.missing.cnp?.trim();
  if (cnp && !cnpPattern.test(cnp)) problems.push('cnp');
  if (!confirmed) problems.push('confirm');
  return problems;
}

export const isEmptyDraft = (statement: PortalStatement) => {
  const { draft } = statement;
  return (
    draft.statementText === null &&
    draft.parentOneFirstName === null &&
    draft.parentTwoFirstName === null &&
    draft.idDocumentNumber === null
  );
};

export const eventDayOf = (instant: string, locale: string) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ro-RO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Bucharest',
  }).format(new Date(instant));

export const eventTimeOf = (instant: string, locale: string) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ro-RO', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Bucharest',
  }).format(new Date(instant));

export const romanianDayString = (isoDate: string, locale: string) =>
  eventDayOf(`${isoDate}T12:00:00Z`, locale);
