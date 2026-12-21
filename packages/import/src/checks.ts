import {
  countyCodes,
  decodeCnp,
  fireExtinguisherNorms,
  fireSmokingPolicies,
  isValidCnp,
  isValidCui,
  maxEquipmentDurationMonths,
  maxTrainingIntervalMonths,
  normalizeCnp,
  periodicTrainingMinutesOptions,
  proposedIncluded,
  staffCategories,
  trainingIntervalChoices,
  workplaceKinds,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import {
  companyWords,
  findQuote,
  type FoldedText,
  foldName,
  foldText,
  foldWithOffsets,
  sameAddress,
  sameSpelling,
  similar,
  streetKey,
} from './match';
import { withNameSpellings } from './name-spellings';
import { type Field, type Flag, type Option, type Proposal, type Source } from './proposal';
import { intervalWords } from './wire';

export interface CheckInput {
  // Null for a file without text to search, such as a photograph.
  files: Record<string, string | null>;
  // The client's files the reading did not get, as the own instructions, searched for names.
  setAsideFiles?: Record<string, string>;
  // Into an existing client, its identity is the app's and is never missing.
  clientExists?: boolean;
}

type FieldGroups = Record<string, Record<string, Field<string | number>>>;

function fieldGroups(proposal: Proposal): FieldGroups {
  return {
    client: proposal.client,
    trainingSchedule: proposal.trainingSchedule,
    fireSafety: proposal.fireSafety,
  } as FieldGroups;
}

const listNames = [
  'workplaces',
  'jobPositions',
  'responsiblePersons',
  'fireEquipment',
  'fireInstallations',
  'protectiveEquipment',
  'employees',
  'substances',
] as const;

type Holds = (quote: string) => boolean;

const digitRuns = (text: string): string[] => text.match(/\d+/g) ?? [];

const holdsDigits =
  (value: string): Holds =>
  (quote) => {
    const digits = value.replace(/\D/g, '');
    return digits === '' || digitRuns(quote).includes(digits);
  };

// A number may be written out ("anual", "luna martie"), so only a quote holding other numbers
// contradicts it.
const holdsNumber =
  (...accepted: number[]): Holds =>
  (quote) => {
    const numbers = digitRuns(quote).map(Number);
    return numbers.length === 0 || numbers.some((number) => accepted.includes(number));
  };

// An area may be written with its thousands grouped ("1.250 mp").
const holdsArea =
  (value: number): Holds =>
  (quote) =>
    holdsNumber(value)(quote) || holdsNumber(value)(quote.replace(/(\d)[.\s](?=\d{3}\b)/g, '$1'));

const nameWords = (value: string) => foldName(value).split(' ').filter(Boolean);

const holdsName =
  (name: string): Holds =>
  (quote) => {
    const words = new Set(nameWords(quote));
    return nameWords(name).every((word) => words.has(word));
  };

// The client's name is one option for every way its documents write the form (see reading).
const holdsCompanyName =
  (name: string): Holds =>
  (quote) => {
    const words = new Set([...nameWords(quote), ...companyWords(quote)]);
    return companyWords(name).every((word) => words.has(word));
  };

const digitFacts = new Set(['client.cui', 'client.caenCode']);
const nameFacts = new Set(['client.legalRepresentativeName', 'client.contactName']);

const holdsIntervalWord =
  (months: number): Holds =>
  (quote) =>
    foldText(quote)
      .split(' ')
      .some((word) =>
        Object.entries(intervalWords).some(
          ([written, count]) => count === months && word.startsWith(written)
        )
      );

function factHolds(field: string, value: string | number): Holds | undefined {
  if (typeof value === 'number') {
    // Durations are often written in hours.
    return field === 'trainingSchedule.periodicTrainingMinutes' && value % 60 === 0
      ? holdsNumber(value, value / 60)
      : field.endsWith('IntervalMonths')
        ? (quote) =>
            digitRuns(quote).length === 0 ||
            holdsMonths(value)(quote) ||
            holdsIntervalWord(value)(quote)
        : holdsNumber(value);
  }
  if (digitFacts.has(field)) return holdsDigits(value);
  if (field === 'client.legalName') return holdsCompanyName(value);
  if (nameFacts.has(field)) return holdsName(value);
  return undefined;
}

function employeeHolds(employee: Proposal['employees'][number]): Holds | undefined {
  const name = employeeName(employee);
  const byCnp = employee.cnp === null ? null : holdsDigits(employee.cnp);
  const byName = name === '' ? null : holdsName(name);
  if (!byCnp && !byName) return undefined;
  return (quote) => Boolean(byCnp?.(quote) || byName?.(quote));
}

const holdsWords =
  (...written: string[]): Holds =>
  (quote) => {
    const words = new Set(foldText(quote).split(' '));
    return written.some((value) =>
      foldText(value)
        .split(' ')
        .every((word) => words.has(word))
    );
  };

const durations = /(\d+(?:[.,]\d+)?|\bun\b|\bone\b)(\s+(?:de\s+)?(?:ani?|years?)\b)?/g;

// A duration in years is the months over twelve: "1 an" is 12 months, never 1.
const holdsMonths =
  (months: number): Holds =>
  (quote) =>
    [...quote.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().matchAll(durations)].some(
      ([, count, inYears]) => {
        if (inYears)
          return (/^\d/.test(count!) ? Number(count!.replace(',', '.')) : 1) * 12 === months;
        return /^\d+$/.test(count!) && Number(count) === months;
      }
    );

function equipmentHolds(entry: Proposal['protectiveEquipment'][number]): Holds {
  const item = holdsWords(entry.item, ...(entry.spelling.item ? [entry.spelling.item] : []));
  const duration = entry.durationMonths === null ? null : holdsMonths(entry.durationMonths);
  return (quote) => item(quote) && (duration?.(quote) ?? true);
}

function itemHolds(
  proposal: Proposal,
  list: (typeof listNames)[number],
  index: number
): Holds | undefined {
  if (list === 'responsiblePersons') return holdsName(proposal.responsiblePersons[index]!.fullName);
  if (list === 'employees') return employeeHolds(proposal.employees[index]!);
  if (list === 'protectiveEquipment') return equipmentHolds(proposal.protectiveEquipment[index]!);
  if (list === 'substances') {
    const { name, spelling } = proposal.substances[index]!;
    // A name joined from several passages is held by a quote naming one of its items.
    return holdsWords(
      ...[name, ...(spelling.name ? [spelling.name] : [])].flatMap((written) => [
        written,
        ...substanceParts(written),
      ])
    );
  }
  return undefined;
}

interface Traced {
  path: string;
  sources: Source[];
  holds?: Holds;
}

function tracedValues(proposal: Proposal): Traced[] {
  const options = Object.entries(fieldGroups(proposal)).flatMap(([group, fields]) =>
    Object.entries(fields).flatMap(([name, field]) =>
      field.options.map((option, index): Traced => ({
        path: `${group}.${name}.options.${index}`,
        sources: option.sources,
        holds: factHolds(`${group}.${name}`, option.value),
      }))
    )
  );
  const items = listNames.flatMap((list) =>
    (proposal[list] as { sources: Source[] }[]).map((item, index): Traced => ({
      path: `${list}.${index}`,
      sources: item.sources,
      holds: itemHolds(proposal, list, index),
    }))
  );
  const workplaceValues = proposal.workplaces.flatMap((workplace, index) =>
    Object.entries(workplace.fieldSources).map(([field, sources]): Traced => ({
      path: `workplaces.${index}.${field}`,
      sources,
      holds:
        field === 'floorAreaM2' && workplace.floorAreaM2 !== null
          ? holdsArea(workplace.floorAreaM2)
          : undefined,
    }))
  );
  // A suggested value is drafted, so no quote holds it; each passage must still be the file's.
  const suggestedValues = proposal.workplaces.flatMap((workplace, index) =>
    Object.entries(workplace.suggested)
      .filter(([field]) => field !== 'officeHasActivity')
      .map(([field, sources]): Traced => ({
        path: `workplaces.${index}.suggested.${field}`,
        sources,
      }))
  );
  const positionValues = proposal.jobPositions.flatMap((position, index) =>
    Object.entries(position.fieldSources).map(([field, sources]): Traced => ({
      path: `jobPositions.${index}.${field}`,
      sources,
      holds:
        field === 'trainingIntervalMonths' && position.trainingIntervalMonths !== null
          ? factHolds(field, position.trainingIntervalMonths)
          : undefined,
    }))
  );
  const roles = proposal.responsiblePersons.flatMap((person, index) =>
    Object.entries(person.roleSources).map(([role, sources]): Traced => ({
      path: `responsiblePersons.${index}.roles.${role}`,
      sources,
    }))
  );
  return [
    ...options,
    ...items,
    ...workplaceValues,
    ...(['workplaces', 'jobPositions'] as const).flatMap((list) =>
      proposal[list].flatMap((item, index) =>
        Object.entries(item.alternatives ?? {}).flatMap(([field, options]) =>
          options.map(({ value, sources }, at) => ({
            path: `${list}.${index}.alternatives.${field}.${at}`,
            sources,
            holds:
              field === 'floorAreaM2' && typeof value === 'number'
                ? holdsArea(value)
                : factHolds(field, value),
          }))
        )
      )
    ),
    ...suggestedValues,
    ...positionValues,
    ...roles,
  ];
}

function foldedOf(
  files: CheckInput['files'],
  cache: Map<string, FoldedText>,
  file: string
): FoldedText | null {
  const text = files[file];
  if (text === null || text === undefined) return null;
  let folded = cache.get(file);
  if (!folded) {
    folded = foldWithOffsets(text);
    cache.set(file, folded);
  }
  return folded;
}

function sourceFlag(
  source: Source,
  path: string,
  files: CheckInput['files'],
  foldedCache: Map<string, FoldedText>
): Flag | null {
  if (!Object.hasOwn(files, source.file)) {
    return { path, code: 'file_not_found', detail: source.file };
  }
  const haystack = foldedOf(files, foldedCache, source.file);
  if (haystack !== null && findQuote(haystack, source.quote) === null) {
    return { path, code: 'quote_not_found' };
  }
  return null;
}

export function checkQuotes(
  proposal: Proposal,
  files: CheckInput['files'],
  foldedCache = new Map<string, FoldedText>()
): Flag[] {
  return tracedValues(proposal).flatMap(({ path, sources, holds }) =>
    sources.flatMap((source, index): Flag[] => {
      const sourcePath = `${path}.sources.${index}`;
      const flag = sourceFlag(source, sourcePath, files, foldedCache);
      if (flag) return [flag];
      return holds && !holds(source.quote)
        ? [{ path: sourcePath, code: 'value_not_in_quote' }]
        : [];
    })
  );
}

// A draft stands only on its passages, so one whose every passage is not in the files has
// nothing behind it and is not proposed (ADR 041).
export function withdrawUnfoundSuggestions(
  proposal: Proposal,
  files: CheckInput['files'],
  foldedCache = new Map<string, FoldedText>()
): Proposal {
  let withdrawn = 0;
  const workplaces = proposal.workplaces.map((workplace) => {
    const unfound = Object.entries(workplace.suggested).filter(
      ([field, sources]) =>
        field !== 'officeHasActivity' &&
        sources.every((source) => sourceFlag(source, '', files, foldedCache) !== null)
    );
    if (unfound.length === 0) return workplace;
    withdrawn += unfound.length;
    const fields = unfound.map(([field]) => field);
    return {
      ...workplace,
      ...Object.fromEntries(fields.map((field) => [field, null])),
      suggested: Object.fromEntries(
        Object.entries(workplace.suggested).filter(([field]) => !fields.includes(field))
      ),
    };
  });
  if (withdrawn === 0) return proposal;
  return {
    ...proposal,
    workplaces,
    withdrawnSuggestions: (proposal.withdrawnSuggestions ?? 0) + withdrawn,
  };
}

export function checkIdentifiers(proposal: Proposal): Flag[] {
  const cuiFlags = proposal.client.cui.options.flatMap((option, index): Flag[] =>
    isValidCui(option.value) ? [] : [{ path: `client.cui.options.${index}`, code: 'invalid_cui' }]
  );
  const cnpFlags = proposal.employees.flatMap((employee, index): Flag[] => {
    if (employee.cnp === null) return [];
    const path = `employees.${index}.cnp`;
    const cnp = normalizeCnp(employee.cnp);
    if (cnp === null || !isValidCnp(cnp)) return [{ path, code: 'invalid_cnp' }];
    const encoded = decodeCnp(cnp).birthDate;
    if (employee.birthDate !== null && encoded !== null && encoded !== employee.birthDate) {
      return [{ path, code: 'cnp_birth_date_mismatch', detail: encoded }];
    }
    return [];
  });
  return [...cuiFlags, ...cnpFlags];
}

type Allowed = (value: string | number) => boolean;

const between =
  (min: number, max: number): Allowed =>
  (value) =>
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

const oneOf =
  (values: readonly (string | number)[]): Allowed =>
  (value) =>
    values.includes(value);

// As the database's length checks count them, after trimming.
const textOf =
  (min: number, max: number): Allowed =>
  (value) =>
    typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;

const wasteKindsAllowed: Allowed = (value) => {
  const kinds = String(value)
    .split(';')
    .map((kind) => kind.trim())
    .filter(Boolean);
  return kinds.length <= 12 && kinds.every((kind) => textOf(2, 240)(kind));
};

const workplaceAllowed: Partial<Record<string, Allowed>> = {
  countyCode: oneOf(countyCodes),
  kind: oneOf(workplaceKinds),
  floorAreaM2: between(1, 1_000_000),
  extinguisherNorm: oneOf(fireExtinguisherNorms),
  assemblyPoint: textOf(2, 240),
  combustibleMaterials: textOf(2, 600),
  ignitionSources: textOf(2, 600),
  fireRiskEquipment: textOf(2, 600),
  specificMeasures: textOf(2, 600),
};

const allowedFacts: Record<string, Record<string, Allowed>> = {
  client: {
    countyCode: oneOf(countyCodes),
    caenCode: (value) => /^[0-9]{4}$/.test(String(value)),
    contactEmail: (value) => z.email().safeParse(value).success,
  },
  trainingSchedule: {
    periodicTrainingMinutes: oneOf(periodicTrainingMinutesOptions),
    administrativeTrainingIntervalMonths: oneOf(
      trainingIntervalChoices.ssm.technical_administrative
    ),
    workerTrainingIntervalMonths: oneOf(trainingIntervalChoices.ssm.execution),
    trainingFirstMonth: between(1, 12),
    trainingDayFrom: between(1, 31),
    trainingDayTo: between(1, 31),
  },
  // OMAI 712/2005 art. 21 and 26.
  fireSafety: {
    periodicTrainingHours: between(2, 8),
    administrativeTrainingIntervalMonths: oneOf(
      trainingIntervalChoices.su.technical_administrative
    ),
    workerTrainingIntervalMonths: oneOf(trainingIntervalChoices.su.execution),
    trainingFirstMonth: between(1, 12),
    trainingDayFrom: between(1, 31),
    trainingDayTo: between(1, 31),
    smokingPolicy: oneOf(fireSmokingPolicies),
    wasteKinds: wasteKindsAllowed,
    wasteCollectors: textOf(2, 160),
  },
};

export const workplaceValueAllowed = (field: string, value: string | number) =>
  workplaceAllowed[field]?.(value) ?? true;

// As `fire_substances.name` takes it.
export const substanceNameAllowed = (name: string) => textOf(2, 160)(name);

// Split by the joining words only, never by word: "ulei" must not meet "ulei uzat". A comma
// between digits is a decimal ("2,5%"), not a list.
export const substanceParts = (name: string) =>
  new Set(
    name
      .split(/\s*(?<!\d),\s*|\s*,(?!\d)\s*|\s+(?:și|şi|si)\s+/iu)
      .map((part) => foldText(part))
      .filter(Boolean)
  );

export function positionValueAllowed(field: string, value: string | number, category: unknown) {
  if (field === 'activities') return textOf(1, 2000)(value);
  if (field === 'staffCategory') return oneOf(staffCategories)(value);
  if (field === 'trainingIntervalMonths')
    return between(
      1,
      category === 'technical_administrative'
        ? maxTrainingIntervalMonths.technical_administrative
        : maxTrainingIntervalMonths.execution
    )(value);
  return true;
}

export function checkAllowedValues(proposal: Proposal): Flag[] {
  const flags: Flag[] = [];
  const flag = (path: string, allowed: boolean) => {
    if (!allowed) flags.push({ path, code: 'value_not_allowed' });
  };
  for (const [group, fields] of Object.entries(fieldGroups(proposal))) {
    for (const [name, field] of Object.entries(fields)) {
      const allowed = allowedFacts[group]?.[name];
      if (!allowed) continue;
      field.options.forEach((option, index) =>
        flag(`${group}.${name}.options.${index}`, allowed(option.value))
      );
    }
  }
  proposal.workplaces.forEach((workplace, index) => {
    for (const [field, allowed] of Object.entries(workplaceAllowed)) {
      const value = workplace[field as keyof typeof workplace];
      if (value === null || allowed === undefined) continue;
      flag(`workplaces.${index}.${field}`, allowed(value as string | number));
    }
    for (const [field, options] of Object.entries(workplace.alternatives ?? {})) {
      options.forEach(({ value }, at) =>
        flag(`workplaces.${index}.alternatives.${field}.${at}`, workplaceValueAllowed(field, value))
      );
    }
  });
  proposal.jobPositions.forEach((position, index) => {
    for (const field of ['trainingIntervalMonths', 'activities', 'staffCategory'] as const) {
      const allowed = (value: string | number) =>
        positionValueAllowed(field, value, position.staffCategory);
      const value = position[field];
      if (value !== null) flag(`jobPositions.${index}.${field}`, allowed(value));
      position.alternatives?.[field]?.forEach((option, at) =>
        flag(`jobPositions.${index}.alternatives.${field}.${at}`, allowed(option.value))
      );
    }
  });
  proposal.fireEquipment.forEach((equipment, index) => {
    const path = `fireEquipment.${index}`;
    const extinguisher = equipment.kind === 'extinguisher';
    if (equipment.capacity !== null) {
      flag(`${path}.capacity`, extinguisher && between(1, 250)(equipment.capacity));
    }
    if (equipment.agent !== null) flag(`${path}.agent`, extinguisher);
    if (!extinguisher) flag(`${path}.wheeled`, !equipment.wheeled);
    if (equipment.count !== null) flag(`${path}.count`, between(1, 999)(equipment.count));
  });
  proposal.substances.forEach((substance, index) =>
    flag(`substances.${index}.name`, substanceNameAllowed(substance.name))
  );
  proposal.protectiveEquipment.forEach((entry, index) => {
    const path = `protectiveEquipment.${index}`;
    if (entry.quantity !== null) flag(`${path}.quantity`, between(1, 999)(entry.quantity));
    if (entry.durationMonths === null) return;
    if (entry.allocation === 'consumable') {
      flags.push({
        path: `${path}.durationMonths`,
        code: 'value_not_allowed',
        detail: 'consumable',
      });
    } else {
      flag(`${path}.durationMonths`, between(1, maxEquipmentDurationMonths)(entry.durationMonths));
    }
  });
  return flags;
}

function duplicates<T extends { otherCompanyName: string | null }>(
  list: string,
  items: T[],
  same: (a: T, b: T) => boolean
): Flag[] {
  return items.flatMap((item, index): Flag[] => {
    const first = items.findIndex(
      (other, otherIndex) =>
        otherIndex < index && other.otherCompanyName === item.otherCompanyName && same(other, item)
    );
    return first === -1
      ? []
      : [{ path: `${list}.${index}`, code: 'duplicate', detail: `${list}.${first}` }];
  });
}

const samePerson = (a: string, b: string) => foldName(a) === foldName(b) || similar(a, b) >= 0.8;

const employeeName = (employee: Proposal['employees'][number]) =>
  [employee.lastName, employee.firstName].filter(Boolean).join(' ');

export function checkDuplicates(proposal: Proposal): Flag[] {
  return [
    ...duplicates(
      'workplaces',
      proposal.workplaces,
      (a, b) =>
        sameAddress(a, b) ||
        (samePerson(a.name, b.name) &&
          (streetKey(a.addressLine) === '' || streetKey(b.addressLine) === ''))
    ),
    // `job_positions.name` is unique per client, compared in lower case and trimmed.
    ...duplicates(
      'jobPositions',
      proposal.jobPositions,
      (a, b) => foldText(a.name) === foldText(b.name)
    ),
    ...duplicates('responsiblePersons', proposal.responsiblePersons, (a, b) =>
      samePerson(a.fullName, b.fullName)
    ),
    ...duplicates('employees', proposal.employees, (a, b) =>
      a.cnp === null || b.cnp === null
        ? employeeName(a) !== '' && samePerson(employeeName(a), employeeName(b))
        : a.cnp === b.cnp
    ),
  ];
}

// An option only another company's passages give is proposed unticked, so it fills nothing yet.
const proposed = (options: Option<unknown>[]) =>
  options.some((option) => option.otherCompanyName === null);

export function checkMissing(proposal: Proposal, options: { clientExists?: boolean } = {}): Flag[] {
  const flags: Flag[] = [];
  if (!options.clientExists) {
    for (const name of ['legalName', 'cui'] as const) {
      if (!proposed(proposal.client[name].options)) {
        flags.push({ path: `client.${name}`, code: 'missing' });
      }
    }
  }
  // An employee proposed unticked lacks nothing until the member ticks it, which the API checks.
  proposal.employees.forEach((employee, index) => {
    if (!proposedIncluded(employee)) return;
    for (const name of ['lastName', 'firstName', 'jobTitle', 'hiredAt'] as const) {
      if (employee[name] === null)
        flags.push({ path: `employees.${index}.${name}`, code: 'missing' });
    }
  });
  // Inventory is replaced when its duration runs out, so the database takes none without one.
  proposal.protectiveEquipment.forEach((entry, index) => {
    if (
      proposedIncluded(entry) &&
      entry.allocation !== 'consumable' &&
      entry.durationMonths === null
    ) {
      flags.push({ path: `protectiveEquipment.${index}.durationMonths`, code: 'missing' });
    }
  });
  return flags;
}

export function checkReferences(proposal: Proposal): Flag[] {
  const flags: Flag[] = [];
  const unresolved = (path: string, reference: { name: string | null; id: string | null }) => {
    if (reference.id === null) {
      flags.push({
        path,
        code: 'unknown_reference',
        ...(reference.name ? { detail: reference.name } : {}),
      });
    }
  };
  proposal.fireEquipment.forEach((equipment, index) =>
    unresolved(`fireEquipment.${index}.workplace`, equipment.workplace)
  );
  proposal.fireInstallations.forEach((installation, index) =>
    unresolved(`fireInstallations.${index}.workplace`, installation.workplace)
  );
  proposal.responsiblePersons.forEach((person, index) => {
    if (person.workplace.name !== null) {
      unresolved(`responsiblePersons.${index}.workplace`, person.workplace);
    }
  });
  proposal.protectiveEquipment.forEach((entry, index) =>
    unresolved(`protectiveEquipment.${index}.jobPosition`, entry.jobPosition)
  );
  return flags;
}

export function checkProposal(
  proposal: Proposal,
  input: CheckInput,
  foldedCache = new Map<string, FoldedText>()
): Flag[] {
  return [
    ...checkMissing(proposal, { clientExists: input.clientExists }),
    ...checkQuotes(proposal, input.files, foldedCache),
    ...checkIdentifiers(proposal),
    ...checkAllowedValues(proposal),
    ...checkDuplicates(proposal),
    ...checkReferences(proposal),
  ];
}

export interface RegisteredCompany {
  cui: string;
  legalName: string;
}

// The API's ANAF lookup: null for a CUI ANAF does not know. It throws when ANAF cannot answer,
// which leaves the CUI unconfirmed rather than flagged.
export interface CompanyRegistry {
  lookup(cui: string): Promise<RegisteredCompany | null>;
}

// By CUI, what the registry answered; a CUI left out was not looked up.
export type Registrations = Map<string, RegisteredCompany | null>;

export function checkRegistrations(proposal: Proposal, registrations: Registrations): Flag[] {
  return proposal.client.cui.options.flatMap((option, index): Flag[] => {
    if (!registrations.has(option.value)) return [];
    const registered = registrations.get(option.value);
    if (!registered) return [{ path: `client.cui.options.${index}`, code: 'cui_not_registered' }];
    const named = proposal.client.legalName.options.some((name) =>
      sameSpelling(name.value, registered.legalName)
    );
    return named
      ? []
      : [{ path: 'client.legalName', code: 'legal_name_differs', detail: registered.legalName }];
  });
}

export async function lookUpRegistrations(
  proposal: Proposal,
  registry: CompanyRegistry
): Promise<Registrations> {
  const cuis = [...new Set(proposal.client.cui.options.map((option) => option.value))].filter(
    isValidCui
  );
  const answers = await Promise.allSettled(cuis.map((cui) => registry.lookup(cui)));
  const registrations: Registrations = new Map();
  answers.forEach((answer, index) => {
    if (answer.status === 'fulfilled') registrations.set(cuis[index]!, answer.value);
  });
  return registrations;
}

export function withChecks(
  proposal: Proposal,
  input: CheckInput & { registrations?: Registrations }
): Proposal {
  const readable = Object.entries(input.files).filter(
    (entry): entry is [string, string] => entry[1] !== null
  );
  const spelled = withNameSpellings(proposal, {
    ...Object.fromEntries(readable),
    ...input.setAsideFiles,
  });
  // An option the spellings add may cite a set-aside file, which is the import's all the same.
  const files = { ...input.files, ...input.setAsideFiles };
  const foldedCache = new Map<string, FoldedText>();
  const proposed = withdrawUnfoundSuggestions(spelled.proposal, files, foldedCache);
  const flags = [...checkProposal(proposed, { ...input, files }, foldedCache), ...spelled.flags];
  if (input.registrations) {
    flags.push(...checkRegistrations(proposed, input.registrations));
  }
  return { ...proposed, flags };
}
