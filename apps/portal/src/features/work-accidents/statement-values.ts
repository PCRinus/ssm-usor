import {
  foldText,
  romanianCounties,
  type StatementDeclaredField,
  statementDeclaredFields,
  statementFieldCanBeOmitted,
  type StatementWorkerField,
} from '@ssm-usor/contracts';

import type { PortalStatementDraft, PortalStatementResponseStatement } from '@/api/generated/api';
import { intlLocaleOf } from '@/lib/format';

export type PortalStatement = PortalStatementResponseStatement;
export type IdDocumentType = 'ci' | 'passport' | 'residence_permit';

const domicileParts = [
  'county',
  'locality',
  'sector',
  'street',
  'number',
  'block',
  'entrance',
  'floor',
  'apartment',
] as const;
export type DomicilePart = (typeof domicileParts)[number];
type DomicileValues = Record<DomicilePart, string>;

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
  birthCounty: string;
  domicile: DomicileValues;
  notApplicable: StatementDeclaredField[];
};

// The domicile is asked box by box, as annex 14 prints it, so the one-line address is no field.
const workerFields: StatementWorkerField[] = ['cnp', 'birthDate', 'birthPlace', 'profession'];

const missingFieldsOf = (statement: PortalStatement) =>
  workerFields.filter((field) => statement.declarant[field] === null);

const emptyDomicile = Object.fromEntries(domicileParts.map((part) => [part, ''])) as DomicileValues;

const countyByFold = new Map(
  romanianCounties.map((county) => [foldText(county.name), county.name])
);
const streetWords =
  /^(str|strada|b[- ]?dul|bd|bulevardul|calea|aleea|sos|soseaua|pta|piata|splaiul|intrarea)\b/;
const countyLabel = /^(jud|judet|judetul)\b\s*/;
const localityLabel = /^(mun|municipiul|oras|orasul|com|comuna|sat|satul|loc|localitatea)\b\s*/;
const buildingLabels = [
  ['number', /(?:^|\s)(?:nr|num[aă]r(?:ul)?)(?:\.\s*|\s+)([\p{L}\d/-]+)/iu],
  ['block', /(?:^|\s)(?:bl|bloc(?:ul)?)(?:\.\s*|\s+)([\p{L}\d/-]+)/iu],
  ['entrance', /(?:^|\s)(?:sc|scara)(?:\.\s*|\s+)([\p{L}\d/-]+)/iu],
  ['floor', /(?:^|\s)(?:et|etaj(?:ul)?)(?:\.\s*|\s+)([\p{L}\d/-]+)/iu],
  ['apartment', /(?:^|\s)(?:ap|apart(?:ament(?:ul)?)?)(?:\.\s*|\s+)([\p{L}\d/-]+)/iu],
  ['sector', /(?:^|\s)(?:sec|sect|sector(?:ul)?)\.?\s*([1-6])\b/iu],
] as const;

// Up to three digits: the year of „1 Decembrie 1918” is part of the street's name.
const bareNumber = /^(.*\p{L}.*?)\s+(\d{1,3}(?:\s?[-/]\s?\d{1,3})?(?:\s?\p{L})?)$/u;

// Only a first guess from the worker record's one line: the declarant sees every box and corrects it.
export function domicileFromLine(line: string | null | undefined): DomicileValues {
  const domicile = { ...emptyDomicile };
  if (!line?.trim()) return domicile;
  const street: string[] = [];
  const plain: string[] = [];
  for (const raw of line.split(/[,;\n]/)) {
    let part = raw.trim();
    for (const [box, label] of buildingLabels) {
      const found = part.match(label);
      if (!found || domicile[box]) continue;
      domicile[box] = found[1]!;
      part = part.replace(found[0], '').trim();
    }
    if (!part) continue;
    const folded = foldText(part);
    const labelEnd = (label: RegExp) => {
      const words = folded.match(label)?.[0].trim().split(' ').length ?? 0;
      return part
        .split(/[\s.]+/)
        .filter(Boolean)
        .slice(words)
        .join(' ');
    };
    if (countyLabel.test(folded)) {
      const name = labelEnd(countyLabel);
      domicile.county = countyByFold.get(foldText(name)) ?? name;
    } else if (localityLabel.test(folded)) domicile.locality = labelEnd(localityLabel);
    else if (countyByFold.has(folded) && !domicile.county)
      domicile.county = countyByFold.get(folded)!;
    else if (streetWords.test(folded) || /\d/.test(part)) street.push(part);
    else plain.push(part);
  }
  if (!domicile.locality && plain.length > 0) domicile.locality = plain.shift()!;
  const numbered = domicile.number ? null : street[0]?.match(bareNumber);
  if (numbered) [, street[0], domicile.number] = numbered as [string, string, string];
  // A village without street names numbers its houses; Mila 23 is the one village with a number.
  const village =
    domicile.number || street.length > 0 || /^mila 23$/i.test(domicile.locality)
      ? null
      : domicile.locality.match(bareNumber);
  if (village) [, domicile.locality, domicile.number] = village as [string, string, string];
  domicile.street = [...street, ...plain].join(', ');
  return domicile;
}

export function valuesOf(statement: PortalStatement): StatementValues {
  const { draft, declarant } = statement;
  const kept = (draft.missingWorkerFields ?? {}) as Partial<Record<StatementWorkerField, string>>;
  const declared = draft.declaredDetails;
  const keptDomicile = Object.fromEntries(
    domicileParts.map((part) => [part, declared.domicile[part] ?? ''])
  ) as DomicileValues;
  const domicileGiven =
    Object.values(keptDomicile).some(Boolean) ||
    declared.notApplicable.some((field) => field.startsWith('domicile'));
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
    birthCounty: declared.birthCounty ?? '',
    domicile: domicileGiven
      ? keptDomicile
      : domicileFromLine(declarant.homeAddress ?? kept.homeAddress),
    notApplicable: declared.notApplicable.filter((field) =>
      statementFieldCanBeOmitted(field, draft.idDocumentType ?? 'ci')
    ),
  };
}

const orNull = (value: string) => (value.trim() === '' ? null : value.trim());

export const cnpPattern = /^\d{13}$/;

export function hasPartialCnp(
  { declarant }: Pick<PortalStatement, 'declarant'>,
  { missing }: StatementValues
) {
  const cnp = missing.cnp?.trim();
  // Once the record has a CNP the field is gone, whatever was left in it.
  return declarant.cnp === null && Boolean(cnp) && !cnpPattern.test(cnp!);
}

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
  const absent = new Set(
    values.notApplicable.filter((field) => statementFieldCanBeOmitted(field, values.idType))
  );
  const given = (field: StatementDeclaredField, value: string) =>
    absent.has(field) ? null : orNull(value);
  const { domicile } = values;
  return {
    parentOneFirstName: given('parentOne', values.parentOne),
    parentTwoFirstName: given('parentTwo', values.parentTwo),
    idDocumentType: values.idType,
    idDocumentSeries: ci ? orNull(values.idSeries) : null,
    idDocumentNumber: orNull(values.idNumber),
    idDocumentIssuer: given('idIssuer', values.idIssuer),
    idDocumentIssuedOn: given('idIssuedOn', values.idIssuedOn),
    missingWorkerFields: keptWorkerFields({
      ...values.missing,
      ...(absent.has('birthPlace') && { birthPlace: '' }),
      ...(absent.has('profession') && { profession: '' }),
    }),
    declaredDetails: {
      birthCounty: given('birthCounty', values.birthCounty),
      domicile: {
        county: given('domicileCounty', domicile.county),
        locality: given('domicileLocality', domicile.locality),
        sector: orNull(domicile.sector),
        street: given('domicileStreet', domicile.street),
        number: orNull(domicile.number),
        block: orNull(domicile.block),
        entrance: orNull(domicile.entrance),
        floor: orNull(domicile.floor),
        apartment: orNull(domicile.apartment),
      },
      notApplicable: [...absent],
    },
    statementText: orNull(values.statementText),
  };
}

export type StatementStep = 'data' | 'identity' | 'home' | 'story' | 'read';

export type StatementProblem =
  'text' | 'idSeries' | 'idNumber' | 'cnp' | 'confirm' | StatementDeclaredField;

export const stepOf: Record<StatementProblem, StatementStep> = {
  confirm: 'data',
  cnp: 'data',
  profession: 'data',
  idSeries: 'identity',
  idNumber: 'identity',
  idIssuer: 'identity',
  idIssuedOn: 'identity',
  parentOne: 'home',
  parentTwo: 'home',
  birthPlace: 'home',
  birthCounty: 'home',
  domicileCounty: 'home',
  domicileLocality: 'home',
  domicileStreet: 'home',
  text: 'story',
};

export const isDeclaration = (statement: Pick<PortalStatement, 'role'>) =>
  statement.role === 'medical_declaration';

// The art. 134 declaration has no prescribed form: the worker's own account is all it asks.
export const stepsOf = (statement: Pick<PortalStatement, 'role'>): StatementStep[] =>
  isDeclaration(statement)
    ? ['data', 'story', 'read']
    : ['data', 'identity', 'home', 'story', 'read'];

function declaredValuesOf(
  values: StatementValues,
  declarant: PortalStatement['declarant']
): Record<StatementDeclaredField, string> {
  return {
    parentOne: values.parentOne,
    parentTwo: values.parentTwo,
    idIssuer: values.idIssuer,
    idIssuedOn: values.idIssuedOn,
    birthPlace: declarant.birthPlace ?? values.missing.birthPlace ?? '',
    birthCounty: values.birthCounty,
    domicileCounty: values.domicile.county,
    domicileLocality: values.domicile.locality,
    domicileStreet: values.domicile.street,
    profession: declarant.profession ?? values.missing.profession ?? '',
  };
}

/**
 * Drops the „nu e cazul” of a field that has been filled in since, and adds it to the empty ones
 * `alsoMark` picks. A field is picked only once its step was left with it empty: a mark on the
 * domicile hides the first guess from the record, so an early one would lose it.
 */
export function withEmptyMarked(
  values: StatementValues,
  statement: Pick<PortalStatement, 'role' | 'declarant'>,
  alsoMark: (field: StatementDeclaredField) => boolean = () => false
): StatementValues {
  if (isDeclaration(statement)) return values;
  const declared = declaredValuesOf(values, statement.declarant);
  return {
    ...values,
    notApplicable: statementDeclaredFields.filter(
      (field) =>
        statementFieldCanBeOmitted(field, values.idType) &&
        declared[field].trim() === '' &&
        (values.notApplicable.includes(field) || alsoMark(field))
    ),
  };
}

export function problemsOf(
  statement: Pick<PortalStatement, 'role' | 'declarant'>,
  values: StatementValues,
  confirmed: boolean
): StatementProblem[] {
  const problems: StatementProblem[] = [];
  if (!confirmed) problems.push('confirm');
  if (values.statementText.trim() === '') problems.push('text');
  if (isDeclaration(statement)) return problems;
  if (values.idType === 'ci' && values.idSeries.trim() === '') problems.push('idSeries');
  if (values.idNumber.trim() === '') problems.push('idNumber');
  if (hasPartialCnp(statement, values)) problems.push('cnp');
  const declared = declaredValuesOf(values, statement.declarant);
  for (const field of statementDeclaredFields) {
    if (declared[field].trim() === '' && !statementFieldCanBeOmitted(field, values.idType))
      problems.push(field);
  }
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
  new Intl.DateTimeFormat(intlLocaleOf(locale), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Bucharest',
  }).format(new Date(instant));

export const eventTimeOf = (instant: string, locale: string) =>
  new Intl.DateTimeFormat(intlLocaleOf(locale), {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Bucharest',
  }).format(new Date(instant));
