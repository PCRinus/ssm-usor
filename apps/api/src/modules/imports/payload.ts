import {
  assemblyPointPath,
  clientImportValuesDiffer,
  fireEquipmentCountPath,
  fireScheduleStartFills,
  type ImportBlocker,
  type ImportChanges,
  importedTrainingInterval,
  importWorkplaceTarget,
  maxEquipmentDurationMonths,
  offeredTrainingInterval,
  officeActivityPath,
  postsAfterImport,
  proposedIncluded,
  registeredNameOffer,
  registeredNameTaken,
  resolveClientImportField,
  smokingPlacePath,
  staffCategoriesWithPosts,
  type StaffCategory,
  substancesStatePath,
  suggestedValuesPath,
  suggestedWorkplaceFieldNames,
  type TrainingDomain,
} from '@ssm-usor/contracts';
import {
  equipmentConflicts,
  type Field,
  type Flag,
  foldText,
  positionValueAllowed,
  type Proposal,
  proposedEmployeeSchema,
  proposedFireEquipmentSchema,
  proposedFireInstallationSchema,
  proposedJobPositionSchema,
  proposedProtectiveEquipmentSchema,
  proposedResponsiblePersonSchema,
  proposedSubstanceSchema,
  proposedWorkplaceSchema,
  sameName,
  substanceNameAllowed,
  workplaceValueAllowed,
} from '@ssm-usor/import';
import type { z } from 'zod';

type Value = string | number;
type ColumnValue = Value | boolean | string[];
type Row = Record<string, unknown>;
type FieldChange = ImportChanges['fields'][string];
type ItemChange = ImportChanges['items'][string];

export interface ExistingRecords {
  client: Row | null;
  fireSafety: Row | null;
  workplaces: ({
    id: string;
    name: string;
    address_line: string | null;
    locality?: string | null;
    county_code?: string | null;
    is_registered_office?: boolean;
    office_has_activity?: boolean;
  } & Partial<Record<string, unknown>>)[];
  jobPositions: {
    id: string;
    name: string;
    staff_category?: string;
    activities?: string | null;
    training_interval_months?: number | null;
  }[];
  employees: { id: string; last_name: string; first_name: string; cnp: string | null }[];
  responsiblePersons: { full_name: string }[];
  substances: { name: string }[];
}

export const noExistingRecords: ExistingRecords = {
  client: null,
  fireSafety: null,
  workplaces: [],
  jobPositions: [],
  employees: [],
  responsiblePersons: [],
  substances: [],
};

export interface RegisteredCompany {
  cui: string;
  legalName: string;
  vatPayer: boolean;
  inactive: boolean;
}

const clientColumns: Record<string, string> = {
  'client.legalName': 'legal_name',
  'client.cui': 'cui',
  'client.tradeRegisterNumber': 'trade_register_number',
  'client.caenCode': 'caen_code',
  'client.countyCode': 'county_code',
  'client.locality': 'locality',
  'client.addressLine': 'address_line',
  'client.legalRepresentativeName': 'legal_representative_name',
  'client.legalRepresentativeRole': 'legal_representative_role',
  'client.contactName': 'contact_name',
  'client.contactPhone': 'contact_phone',
  'client.contactEmail': 'contact_email',
  'trainingSchedule.periodicTrainingMinutes': 'periodic_training_minutes',
  'trainingSchedule.administrativeTrainingIntervalMonths':
    'administrative_training_interval_months',
  'trainingSchedule.workerTrainingIntervalMonths': 'worker_training_interval_months',
  'trainingSchedule.trainingFirstMonth': 'training_first_month',
  'trainingSchedule.trainingDayFrom': 'training_day_from',
  'trainingSchedule.trainingDayTo': 'training_day_to',
  'trainingSchedule.administrativeTrainingNotApplicable': 'administrative_training_not_applicable',
  'trainingSchedule.workerTrainingNotApplicable': 'worker_training_not_applicable',
};

const fireSafetyColumns: Record<string, string> = {
  'fireSafety.periodicTrainingHours': 'periodic_training_hours',
  'fireSafety.administrativeTrainingIntervalMonths': 'administrative_training_interval_months',
  'fireSafety.workerTrainingIntervalMonths': 'worker_training_interval_months',
  'fireSafety.trainingFirstMonth': 'training_first_month',
  'fireSafety.trainingDayFrom': 'training_day_from',
  'fireSafety.trainingDayTo': 'training_day_to',
  'fireSafety.smokingPolicy': 'smoking_policy',
  'fireSafety.smokingPlace': 'smoking_place',
  'fireSafety.wasteContractor': 'waste_contractor',
  'fireSafety.wasteKinds': 'waste_kinds',
  'fireSafety.wasteCollectors': 'waste_collectors',
  'fireSafety.hasThirdParties': 'has_third_parties',
  'fireSafety.substancesState': 'substances_state',
};

const integerColumns = new Set([
  'periodic_training_minutes',
  'administrative_training_interval_months',
  'worker_training_interval_months',
  'training_first_month',
  'training_day_from',
  'training_day_to',
  'periodic_training_hours',
]);

const notApplicablePaths = new Set([
  'trainingSchedule.administrativeTrainingNotApplicable',
  'trainingSchedule.workerTrainingNotApplicable',
]);

const intervalColumns: Record<StaffCategory, string> = {
  execution: 'worker_training_interval_months',
  technical_administrative: 'administrative_training_interval_months',
};

const intervalPaths: Record<string, { domain: TrainingDomain; category: StaffCategory }> = {
  'trainingSchedule.workerTrainingIntervalMonths': { domain: 'ssm', category: 'execution' },
  'trainingSchedule.administrativeTrainingIntervalMonths': {
    domain: 'ssm',
    category: 'technical_administrative',
  },
  'fireSafety.workerTrainingIntervalMonths': { domain: 'su', category: 'execution' },
  'fireSafety.administrativeTrainingIntervalMonths': {
    domain: 'su',
    category: 'technical_administrative',
  },
};

const schedulePaths = new Set([
  ...Object.keys(clientColumns).filter(
    (path) => path.startsWith('trainingSchedule.') && !notApplicablePaths.has(path)
  ),
  'fireSafety.periodicTrainingHours',
  'fireSafety.administrativeTrainingIntervalMonths',
  'fireSafety.workerTrainingIntervalMonths',
  'fireSafety.trainingFirstMonth',
  'fireSafety.trainingDayFrom',
  'fireSafety.trainingDayTo',
]);

const intervalPathOf = (domain: TrainingDomain, category: StaffCategory) =>
  Object.entries(intervalPaths).find(
    ([, interval]) => interval.domain === domain && interval.category === category
  )![0];

const scheduleColumns = [
  'periodic_training_hours',
  'administrative_training_interval_months',
  'worker_training_interval_months',
  'training_first_month',
  'training_day_from',
  'training_day_to',
];

// The proposal's yes or no is "true" or "false".
const booleanColumns = new Set([
  'administrative_training_not_applicable',
  'worker_training_not_applicable',
  'has_third_parties',
]);

const workplaceColumns: Record<string, string> = {
  name: 'name',
  isRegisteredOffice: 'is_registered_office',
  countyCode: 'county_code',
  locality: 'locality',
  addressLine: 'address_line',
  activity: 'activity',
  kind: 'kind',
  floorAreaM2: 'floor_area_m2',
  extinguisherNorm: 'extinguisher_norm',
  assemblyPoint: 'assembly_point',
  combustibleMaterials: 'combustible_materials',
  ignitionSources: 'ignition_sources',
  fireRiskEquipment: 'fire_risk_equipment',
  specificMeasures: 'specific_measures',
};

// What an office where no activity takes place does not carry (ADR 041).
const officeSuColumns = [
  'kind',
  'floor_area_m2',
  'extinguisher_norm',
  'assembly_point',
  'combustible_materials',
  'ignition_sources',
  'fire_risk_equipment',
  'specific_measures',
];

const jobPositionColumns: Record<string, string> = {
  name: 'name',
  staffCategory: 'staff_category',
  workZone: 'work_zone',
  activities: 'activities',
  trainingIntervalMonths: 'training_interval_months',
};

const sections = [
  'client',
  'trainingSchedule',
  'fireSafety',
  'workplaces',
  'jobPositions',
  'responsiblePersons',
  'fireEquipment',
  'fireInstallations',
  'protectiveEquipment',
  'employees',
  'substances',
  // Per suggested value (ADR 041): kept unchanged, changed, or left empty as `unticked`.
  'suggestedValues',
] as const;

type Section = (typeof sections)[number];

export type Quality = Record<Section, { changed: number; unticked: number; kept: number }>;

// A flag on a value the member left as proposed keeps it from being written.
const invalidCodes = new Set(['value_not_allowed', 'invalid_cui', 'invalid_cnp']);

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const empty = (value: unknown) =>
  value === null ||
  value === undefined ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

function columnValue(column: string, value: Value | null): ColumnValue | null {
  if (value === null) return null;
  if (booleanColumns.has(column)) {
    const text = String(value).trim();
    return text === 'true' ? true : text === 'false' ? false : null;
  }
  if (column === 'waste_kinds') {
    const kinds = String(value)
      .split(';')
      .map((kind) => kind.trim())
      .filter(Boolean);
    return kinds.length > 0 ? kinds : null;
  }
  if (!integerColumns.has(column)) return String(value).trim() || null;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isFinite(number) ? number : null;
}

interface Resolution {
  value: Value | null;
  // The option taken, whose flags then apply; null for the member's own value or nothing.
  option: number | null;
  choice: boolean;
  changed: boolean;
  unticked: boolean;
}

/** A single value as the member decided it: a choice between own options blocks until made. */
export function resolveField(field: Field<Value>, change: FieldChange | undefined): Resolution {
  const { value, option, status, decision } = resolveClientImportField(field, change);
  return {
    value,
    option,
    choice: status === 'choice',
    changed: decision === 'written' || decision === 'taken',
    unticked: decision === 'unticked',
  };
}

export function anafLegalName(
  proposal: Proposal,
  changes: ImportChanges,
  registered: RegisteredCompany | null | undefined
): string | null {
  const cui = resolveField(proposal.client.cui, changes.fields['client.cui']).value;
  return registeredNameTaken(
    registeredNameOffer(
      proposal.client.legalName,
      changes.fields['client.legalName'],
      cui,
      registered
    )
  );
}

// `client_fire_safety` takes a smoking place only beside designated places, and a pack whose
// decisions disagree may carry a place from the policy the member did not choose.
function smokingPlaceDropped(
  proposal: Proposal,
  changes: ImportChanges,
  intoExistingClient: boolean,
  existing: ExistingRecords
) {
  const change = changes.fields['fireSafety.smokingPolicy'];
  const resolved = resolveField(proposal.fireSafety.smokingPolicy, change);
  if (resolved.choice) return false;
  const current = existing.fireSafety?.smoking_policy;
  const value = columnValue('smoking_policy', resolved.value);
  const written =
    value !== null && (!intoExistingClient || empty(current) || Boolean(change?.replace));
  return (written ? value : current) !== 'designated_places';
}

// Both print on what is posted at the workplace and packs copy both from one client to the next,
// so neither is taken until the member keeps, changes or empties it (ADR 041).
type SiteFact = 'undecided' | 'kept' | 'changed';

function smokingPlaceFact(field: Field<Value>, change: FieldChange | undefined): SiteFact {
  const option = change?.option === undefined ? undefined : field.options[change.option];
  const kept = Boolean(option) || Boolean(change?.replace) || change?.included === true;
  if (change?.value === undefined) return kept ? 'kept' : 'undecided';
  const own = field.options.filter((each) => each.otherCompanyName === null);
  const spelled = option ?? (own.length === 1 ? own[0] : undefined);
  // The document's spelling selected before deciding is stored as the member's value too.
  if (spelled?.spelling !== undefined && change.value === spelled.spelling) {
    return kept ? 'kept' : 'undecided';
  }
  return 'changed';
}

function assemblyPointFact(item: Proposal['workplaces'][number], changes: ImportChanges): SiteFact {
  const written = changes.items[item.id]?.values ?? {};
  if ('assemblyPoint' in written && written.assemblyPoint !== item.spelling.assemblyPoint) {
    return 'changed';
  }
  const option = changes.fields[assemblyPointPath(item.id)]?.option;
  return option === 0 || (option !== undefined && item.alternatives?.assemblyPoint?.[option - 1])
    ? 'kept'
    : 'undecided';
}

// An undecided answer is no answer, which the documents' fills as they fill an empty column.
const decidedFireSafety = (row: Row | null): Row | null =>
  row?.substances_state === 'undecided' ? { ...row, substances_state: null } : row;

function fieldsOf(proposal: Proposal) {
  return Object.entries({
    client: proposal.client,
    trainingSchedule: proposal.trainingSchedule,
    fireSafety: proposal.fireSafety,
  } as Record<string, Record<string, Field<Value>>>).flatMap(([group, fields]) =>
    Object.entries(fields).map(([name, field]) => ({
      section: group as Section,
      path: `${group}.${name}`,
      field,
    }))
  );
}

type ItemList =
  | 'workplaces'
  | 'jobPositions'
  | 'responsiblePersons'
  | 'fireEquipment'
  | 'fireInstallations'
  | 'protectiveEquipment'
  | 'employees'
  | 'substances';

const itemSchemas = {
  workplaces: proposedWorkplaceSchema,
  jobPositions: proposedJobPositionSchema,
  responsiblePersons: proposedResponsiblePersonSchema,
  fireEquipment: proposedFireEquipmentSchema,
  fireInstallations: proposedFireInstallationSchema,
  protectiveEquipment: proposedProtectiveEquipmentSchema,
  employees: proposedEmployeeSchema,
  substances: proposedSubstanceSchema,
} satisfies Record<ItemList, z.ZodType>;

const referenceFields = new Set(['workplace', 'jobPosition', 'employee']);

const allowedDuration = (months: number) => months >= 1 && months <= maxEquipmentDurationMonths;

// A check's flag on a duration may be about its allocation, which the member can change instead.
const settlingFields: Record<string, string[]> = {
  durationMonths: ['durationMonths', 'allocation'],
};

export interface ClientImportPayload {
  client: Row;
  workplaces: Row[];
  job_positions: Row[];
  equipment: Row[];
  employees: Row[];
  responsible_persons: Row[];
  fire_safety?: Row;
  fire_equipment: Row[];
  fire_installations: Row[];
  fire_substances: Row[];
  quality: Quality;
}

export interface Mapping {
  payload: ClientImportPayload;
  blockers: ImportBlocker[];
}

type PayloadInput = {
  proposal: Proposal;
  changes: ImportChanges | null;
  intoExistingClient: boolean;
  existing: ExistingRecords;
  registeredCompany?: RegisteredCompany | null;
};

type Included<T> = { item: T; index: number; values: Record<string, unknown> };

interface PayloadContext {
  proposal: Proposal;
  changes: ImportChanges;
  existing: ExistingRecords;
  intoExistingClient: boolean;
  registeredCompany: RegisteredCompany | null | undefined;
  blockers: ImportBlocker[];
  block: (path: string, code: ImportBlocker['code']) => void;
  quality: Quality;
  flagged: (prefix: string) => Flag[];
  included: <L extends ItemList>(
    list: L,
    proposedOf?: (item: Proposal[L][number]) => boolean,
    options?: { leftOut?: (item: Proposal[L][number]) => boolean; blocks?: boolean }
  ) => Included<Proposal[L][number]>[];
  existingRow: (
    rows: { id: string }[],
    id: string | null | undefined,
    path: string
  ) => string | null | undefined;
}

function payloadContext(input: PayloadInput): PayloadContext {
  const { proposal, existing, intoExistingClient } = input;
  const changes: ImportChanges = input.changes ?? { fields: {}, items: {} };
  const blockers: ImportBlocker[] = [];
  const block = (path: string, code: ImportBlocker['code']) => {
    if (!blockers.some((known) => known.path === path && known.code === code)) {
      blockers.push({ path, code });
    }
  };
  const quality = Object.fromEntries(
    sections.map((section) => [section, { changed: 0, unticked: 0, kept: 0 }])
  ) as Quality;
  const flags = proposal.flags;
  const flagged = (prefix: string) =>
    flags.filter(
      (flag: Flag) =>
        invalidCodes.has(flag.code) && (flag.path === prefix || flag.path.startsWith(`${prefix}.`))
    );

  const included = <L extends ItemList>(
    list: L,
    proposedOf: (item: Proposal[L][number]) => boolean = proposedIncluded,
    options: { leftOut?: (item: Proposal[L][number]) => boolean; blocks?: boolean } = {}
  ): Included<Proposal[L][number]>[] => {
    const items = proposal[list] as Proposal[L][number][];
    const { leftOut = () => false, blocks = true } = options;
    return items.flatMap((item, index) => {
      if (leftOut(item)) return [];
      const change: ItemChange | undefined = changes.items[item.id];
      const proposed = proposedOf(item);
      const take = change?.included ?? proposed;
      // A suggested value is counted on its own, as kept, changed or left empty.
      const suggested = (item as { suggested?: Record<string, unknown> }).suggested ?? {};
      const edited = Object.entries(change?.values ?? {}).some(
        ([key, value]) =>
          !(key in suggested) &&
          !(
            list === 'fireEquipment' &&
            key === 'workplace' &&
            'workplace' in item &&
            item.workplace.id === value
          )
      );
      if (proposed && change?.included === false) quality[list].unticked++;
      if (!take) return [];
      if (edited || (!proposed && change?.included === true)) quality[list].changed++;
      const written = change?.values ?? {};
      const own = Object.fromEntries(
        Object.entries(item as unknown as Record<string, unknown>).filter(
          ([key]) => !referenceFields.has(key)
        )
      );
      // A reference is in `values` only when the member set it; the proposal's is on the item.
      const values: Record<string, unknown> = { ...own, ...written };
      const parsed = (
        itemSchemas[list] as unknown as z.ZodObject<Record<string, z.ZodType>>
      ).safeParse({
        ...(item as unknown as Record<string, unknown>),
        ...Object.fromEntries(Object.entries(written).filter(([key]) => !referenceFields.has(key))),
      });
      if (!blocks) return [{ item, index, values }];
      if (!parsed.success) block(`${list}.${index}`, 'invalid');
      for (const flag of flagged(`${list}.${index}`)) {
        const field = flag.path.split('.')[2];
        if (flag.code === 'value_not_allowed' && (list === 'workplaces' || list === 'jobPositions'))
          continue;
        const settledBy = field === undefined ? [] : (settlingFields[field] ?? [field]);
        if (!settledBy.some((name) => name in written)) block(flag.path, 'invalid');
      }
      return [{ item, index, values }];
    });
  };

  // The member picked the row on the review; it may have been archived since, or never be the
  // client's, which the database would refuse as a broken payload.
  const existingRow = (
    rows: { id: string }[],
    id: string | null | undefined,
    path: string
  ): string | null | undefined => {
    if (id === undefined || id === null || !intoExistingClient) return id;
    if (rows.some((row) => row.id === id)) return id;
    block(path, 'unknown_reference');
    return null;
  };
  return {
    proposal,
    changes,
    existing,
    intoExistingClient,
    registeredCompany: input.registeredCompany,
    blockers,
    block,
    quality,
    flagged,
    included,
    existingRow,
  };
}

const reference = (written: unknown, proposedId: string | null) =>
  written === undefined ? proposedId : typeof written === 'string' ? written : null;

function clientFields(ctx: PayloadContext) {
  const {
    proposal,
    changes,
    existing,
    intoExistingClient,
    registeredCompany,
    blockers,
    block,
    quality,
    flagged,
  } = ctx;
  const existingFire = decidedFireSafety(existing.fireSafety);
  const client: Row = {};
  const clientReplace: string[] = [];
  const fireSafety: Row = {};
  const fireReplace: string[] = [];
  const placeDropped = smokingPlaceDropped(proposal, changes, intoExistingClient, existing);
  const anafName = intoExistingClient ? null : anafLegalName(proposal, changes, registeredCompany);
  const applyField = ({ section, path, field }: ReturnType<typeof fieldsOf>[number]) => {
    const change = changes.fields[path];
    const interval = intervalPaths[path];
    const resolved: Resolution =
      path === 'client.legalName' && anafName !== null
        ? { value: anafName, option: null, choice: false, changed: false, unticked: false }
        : resolveField(field, change);
    const fact = path === smokingPlacePath ? smokingPlaceFact(field, change) : null;
    const keptAsRead = fact === 'kept' && change?.value === undefined;
    if (resolved.changed && !keptAsRead) quality[section].changed++;
    if (resolved.unticked) quality[section].unticked++;
    const inFireSafety = path in fireSafetyColumns;
    const column = inFireSafety ? fireSafetyColumns[path] : clientColumns[path];
    const current = column && (inFireSafety ? existingFire : existing.client)?.[column];
    // An existing client's schedule and substances answer keep their own value unless the member
    // takes the documents'.
    const keepsOwn =
      intoExistingClient &&
      (schedulePaths.has(path) || path === substancesStatePath) &&
      !empty(current);
    if (resolved.choice && !keepsOwn) block(path, 'choice');
    if (!column) return;
    const value = columnValue(column, resolved.value);
    const replace = Boolean(change?.replace) && intoExistingClient;
    const written = !intoExistingClient || empty(current) || replace;
    if (value === null) return;
    if (column === 'cui' && intoExistingClient) return;
    if (fact === 'undecided' && written) {
      block(path, 'choice');
      return;
    }
    if (
      intoExistingClient &&
      !empty(current) &&
      !replace &&
      clientImportValuesDiffer(current, value)
    ) {
      quality[section].kept++;
    }
    if (
      written &&
      resolved.option !== null &&
      flagged(`${path}.options.${resolved.option}`).length
    ) {
      block(path, 'invalid');
    } else if (
      interval &&
      written &&
      !offeredTrainingInterval(interval.domain, interval.category, Number(value))
    ) {
      block(path, 'choice');
    }
    (inFireSafety ? fireSafety : client)[column] = value;
    if (replace) (inFireSafety ? fireReplace : clientReplace).push(column);
  };
  for (const entry of fieldsOf(proposal)) {
    if (entry.path === smokingPlacePath && placeDropped) continue;
    // A category applies when the client keeps posts in it, so a declared exclusion is not
    // written, nor waited for (ADR 039).
    if (notApplicablePaths.has(entry.path)) continue;
    if (entry.path in intervalPaths) continue;
    applyField(entry);
  }
  if (!intoExistingClient) {
    for (const [path, column] of [
      ['client.legalName', 'legal_name'],
      ['client.cui', 'cui'],
    ] as const) {
      if (client[column] === undefined && !blockers.some((known) => known.path === path)) {
        block(path, 'missing');
      }
    }
    const vatPayer = changes.fields['client.vatPayer']?.value;
    if (vatPayer === 'true' || vatPayer === 'false') {
      client.vat_payer = vatPayer === 'true';
    } else if (
      registeredCompany &&
      client.cui !== undefined &&
      registeredCompany.cui === client.cui
    ) {
      client.vat_payer = registeredCompany.vatPayer;
    }
  }
  return { client, clientReplace, fireSafety, fireReplace, existingFire, applyField };
}

// import_patch fills empty columns and replaces a populated one only by explicit request.
const writesColumn = (existing: Row | null | undefined, row: Row) => (column: string) =>
  empty(existing?.[column]) || ((row.replace as string[] | undefined) ?? []).includes(column);

function workplacesOf(ctx: PayloadContext) {
  const { changes, existing, intoExistingClient, block, quality, included } = ctx;
  const workplaceKeys = new Set<string>();
  // By the proposal's workplace id, and by the client's own id for an existing office.
  const inactiveOffices = new Set<string>();
  for (const workplace of existing.workplaces) {
    if (workplace.office_has_activity === false) inactiveOffices.add(workplace.id);
  }
  const includedWorkplaces = included('workplaces');
  // An office with no activity needs another workplace of the client where activity takes place.
  const pointsBeside =
    includedWorkplaces.some(({ values }) => values.isRegisteredOffice !== true) ||
    (intoExistingClient &&
      existing.workplaces.some((workplace) => workplace.is_registered_office === false));
  // `client_workplaces` takes one registered office per client.
  for (const { index } of includedWorkplaces
    .filter(({ values }) => values.isRegisteredOffice === true)
    .slice(1)) {
    block(`workplaces.${index}.isRegisteredOffice`, 'invalid');
  }
  const sites = existing.workplaces.map((site) => ({
    id: site.id,
    name: site.name,
    addressLine: site.address_line,
    locality: site.locality,
    countyCode: site.county_code,
    isRegisteredOffice: site.is_registered_office,
  }));
  const workplaces = includedWorkplaces.map(({ item, index, values }) => {
    workplaceKeys.add(item.id);
    const change = changes.items[item.id];
    const row: Row = { key: item.id };
    for (const [field, column] of Object.entries(workplaceColumns)) {
      if (!empty(values[field])) row[column] = values[field];
    }
    if (intoExistingClient) {
      const match = importWorkplaceTarget(values, sites, change?.existingId);
      if (match === undefined)
        block(
          `workplaces.${index}.existingId`,
          change?.existingId ? 'unknown_reference' : 'choice'
        );
      if (match) {
        row.id = match;
        const replace = (change?.replace ?? []).flatMap((field) =>
          workplaceColumns[field] ? [workplaceColumns[field]!] : []
        );
        if (replace.length) row.replace = replace;
      }
    }
    const own = row.id ? existing.workplaces.find((workplace) => workplace.id === row.id) : null;
    const writes = writesColumn(own, row);
    const validatedRow = () => {
      for (const [field, column] of Object.entries(workplaceColumns)) {
        const value = row[column];
        if (
          writes(column) &&
          (typeof value === 'number' || typeof value === 'string') &&
          !workplaceValueAllowed(field, value)
        ) {
          block(`workplaces.${index}.${field}`, 'invalid');
          delete row[column];
        }
      }
      return row;
    };
    if (own?.office_has_activity === false) {
      inactiveOffices.add(item.id);
      for (const column of officeSuColumns) delete row[column];
      const replace = ((row.replace as string[] | undefined) ?? []).filter(
        (column) => !officeSuColumns.includes(column)
      );
      if (replace.length) row.replace = replace;
      else delete row.replace;
      return validatedRow();
    }
    // An existing workplace keeps its own answer, which is never empty.
    if (
      item.suggested.officeHasActivity &&
      !item.officeHasActivity &&
      values.isRegisteredOffice === true &&
      !row.id &&
      pointsBeside
    ) {
      const option = changes.fields[officeActivityPath(item.id)]?.option;
      if (option === 0) {
        quality.suggestedValues.kept++;
        inactiveOffices.add(item.id);
        row.office_has_activity = false;
        for (const column of officeSuColumns) delete row[column];
        return validatedRow();
      }
      if (option === 1) quality.suggestedValues.changed++;
      else block(officeActivityPath(item.id), 'choice');
    }
    if (
      !empty(item.assemblyPoint) &&
      writes('assembly_point') &&
      assemblyPointFact(item, changes) === 'undecided'
    ) {
      block(assemblyPointPath(item.id), 'choice');
      delete row.assembly_point;
    }
    const written = change?.values ?? {};
    const point = changes.fields[assemblyPointPath(item.id)]?.option;
    if (point && writes('assembly_point') && !('assemblyPoint' in written)) {
      const selected = item.alternatives?.assemblyPoint?.[point - 1];
      if (selected) row.assembly_point = selected.value;
    }
    for (const field of Object.keys(item.alternatives ?? {})) {
      const column = workplaceColumns[field];
      if (field === 'assemblyPoint' || !column || field in written || !writes(column)) continue;
      block(`workplaces.${index}.${field}`, 'choice');
      delete row[column];
    }
    const asked = suggestedWorkplaceFieldNames.filter((field) => {
      if (!item.suggested[field]) return false;
      // A mobile site has no norm; one suggested before the member changed the kind is dropped.
      if (field === 'extinguisherNorm' && values.kind === 'mobile_site' && !(field in written)) {
        delete row.extinguisher_norm;
        return false;
      }
      return writes(workplaceColumns[field]!);
    });
    if (asked.length > 0) {
      if (changes.fields[suggestedValuesPath(item.id)]?.option !== 0) {
        block(suggestedValuesPath(item.id), 'choice');
        for (const field of asked) delete row[workplaceColumns[field]!];
      } else {
        for (const field of asked) {
          if (!(field in written)) quality.suggestedValues.kept++;
          else if (empty(written[field])) quality.suggestedValues.unticked++;
          else if (clientImportValuesDiffer(item[field], written[field]))
            quality.suggestedValues.changed++;
          else quality.suggestedValues.kept++;
        }
      }
    }
    return validatedRow();
  });
  const workplaceReference = (
    value: string | null,
    path: string,
    required: boolean
  ): Row | null => {
    if (value === null) {
      if (required) block(path, 'unknown_reference');
      return {};
    }
    if (workplaceKeys.has(value)) return { workplace_key: value };
    if (
      uuidPattern.test(value) &&
      existing.workplaces.some((workplace) => workplace.id === value)
    ) {
      return { workplace_id: value };
    }
    block(path, 'unknown_reference');
    return null;
  };
  const atInactiveOffice = (reference: Row) =>
    inactiveOffices.has(String(reference.workplace_key ?? reference.workplace_id));
  return { workplaces, workplaceKeys, inactiveOffices, workplaceReference, atInactiveOffice };
}

function positionsOf(ctx: PayloadContext) {
  const { proposal, changes, existing, intoExistingClient, block, included, existingRow } = ctx;
  const positionKeys = new Set<string>();
  const positionValues = included('jobPositions');
  const jobPositions = positionValues.map(({ item, index, values }) => {
    positionKeys.add(item.id);
    const change = changes.items[item.id];
    const row: Row = { key: item.id };
    for (const [field, column] of Object.entries(jobPositionColumns)) {
      if (!empty(values[field])) row[column] = values[field];
    }
    const chosen = existingRow(existing.jobPositions, change?.existingId, `jobPositions.${index}`);
    if (intoExistingClient && chosen && change) {
      row.id = chosen;
      const replace = (change.replace ?? []).flatMap((field) =>
        jobPositionColumns[field] ? [jobPositionColumns[field]!] : []
      );
      if (replace.length) row.replace = replace;
    }
    const own = intoExistingClient
      ? existing.jobPositions.find((post) =>
          row.id
            ? post.id === row.id
            : post.name.trim().toLowerCase() === String(row.name).trim().toLowerCase()
        )
      : undefined;
    const writes = writesColumn(own, row);
    const category = writes('staff_category') ? row.staff_category : own?.staff_category;
    for (const [field, column] of Object.entries(jobPositionColumns)) {
      if (!writes(column)) continue;
      if (item.alternatives?.[field]?.length && !(field in (change?.values ?? {}))) {
        block(`jobPositions.${index}.${field}`, 'choice');
        delete row[column];
        continue;
      }
      const value = row[column];
      if (
        (typeof value === 'number' || typeof value === 'string') &&
        !positionValueAllowed(field, value, category)
      ) {
        block(`jobPositions.${index}.${field}`, 'invalid');
        delete row[column];
      }
    }
    return row;
  });
  const positionReference = (value: string | null, path: string): Row | null => {
    if (value !== null && positionKeys.has(value)) return { job_position_key: value };
    if (
      value !== null &&
      uuidPattern.test(value) &&
      existing.jobPositions.some((position) => position.id === value)
    ) {
      return { job_position_id: value };
    }
    block(path, 'unknown_reference');
    return null;
  };

  // An entry goes with the post the documents gave it, unless the member moved it to another.
  const leftOutPositions = new Set(
    proposal.jobPositions.filter((item) => !positionKeys.has(item.id)).map((item) => item.id)
  );
  const withItsPosition = (item: Proposal['protectiveEquipment'][number]) =>
    proposedIncluded(item) &&
    (changes.items[item.id]?.values?.jobPosition !== undefined ||
      item.jobPosition.id === null ||
      !leftOutPositions.has(item.jobPosition.id));
  const equipment = included('protectiveEquipment', withItsPosition).flatMap(
    ({ item, index, values }) => {
      const position = positionReference(
        reference(values.jobPosition, item.jobPosition.id),
        `protectiveEquipment.${index}.jobPosition`
      );
      if (empty(values.risk)) block(`protectiveEquipment.${index}.risk`, 'missing');
      // `job_position_equipment` takes a duration for inventory only, and none for a consumable.
      const duration = `protectiveEquipment.${index}.durationMonths`;
      if (values.allocation === 'consumable') {
        if (!empty(values.durationMonths)) block(duration, 'invalid');
      } else if (empty(values.durationMonths)) {
        block(duration, 'missing');
      } else if (!allowedDuration(Number(values.durationMonths))) {
        block(duration, 'invalid');
      }
      if (!position) return [];
      return [
        dropEmpty({
          ...position,
          risk: values.risk,
          item: values.item,
          quantity: values.quantity,
          duration_months: values.durationMonths,
          allocation: values.allocation,
        }),
      ];
    }
  );
  return { jobPositions, positionValues, equipment, positionReference };
}

function employeesOf(ctx: PayloadContext, { positionReference }: ReturnType<typeof positionsOf>) {
  const { existing, intoExistingClient, block, quality, included } = ctx;
  const employeeKeys = new Map<string, string>();
  const existingEmployeeOf = (values: Record<string, unknown>) =>
    existing.employees.find(
      (employee) =>
        (!empty(values.cnp) && employee.cnp === values.cnp) ||
        (!empty(values.lastName) &&
          !empty(values.firstName) &&
          sameName(
            `${employee.last_name} ${employee.first_name}`,
            `${String(values.lastName)} ${String(values.firstName)}`
          ))
    );
  const employees = included('employees').flatMap(({ item, index, values }) => {
    const known = intoExistingClient ? existingEmployeeOf(values) : undefined;
    const name = [values.lastName, values.firstName].filter((part) => !empty(part)).join(' ');
    employeeKeys.set(item.id, name);
    if (known) {
      quality.employees.kept++;
      return [];
    }
    for (const field of ['lastName', 'firstName', 'jobTitle', 'hiredAt'] as const) {
      if (empty(values[field])) block(`employees.${index}.${field}`, 'missing');
    }
    const position =
      values.jobPosition === undefined || values.jobPosition === null
        ? {}
        : (positionReference(String(values.jobPosition), `employees.${index}.jobPosition`) ?? {});
    return [
      dropEmpty({
        key: item.id,
        ...position,
        last_name: values.lastName,
        first_name: values.firstName,
        job_title: values.jobTitle,
        hired_at: values.hiredAt,
        cnp: values.cnp,
      }),
    ];
  });
  const writtenEmployees = new Set(employees.map((row) => String(row.key)));
  const employeeReference = (
    value: unknown,
    fullName: string,
    path: string,
    required: boolean
  ): Row => {
    if (typeof value === 'string') {
      if (writtenEmployees.has(value)) return { employee_key: value };
      if (uuidPattern.test(value) && existing.employees.some((employee) => employee.id === value)) {
        return { employee_id: value };
      }
      block(path, 'unknown_reference');
      return {};
    }
    const named = (first: string, last: string) =>
      sameName(`${last} ${first}`, fullName) || sameName(`${first} ${last}`, fullName);
    const proposed = [...employeeKeys].find(([, name]) => name !== '' && sameName(name, fullName));
    if (proposed && writtenEmployees.has(proposed[0])) return { employee_key: proposed[0] };
    const known = existing.employees.find((employee) =>
      named(employee.first_name, employee.last_name)
    );
    if (known) return { employee_id: known.id };
    if (required) block(path, 'missing');
    return {};
  };
  return { employees, employeeReference };
}

function responsiblePersonsOf(
  ctx: PayloadContext,
  { workplaceReference }: ReturnType<typeof workplacesOf>,
  { employeeReference }: ReturnType<typeof employeesOf>
) {
  const { existing, intoExistingClient, block, quality, included } = ctx;
  return included('responsiblePersons').flatMap(({ item, index, values }) => {
    const fullName = String(values.fullName ?? '');
    if (
      intoExistingClient &&
      existing.responsiblePersons.some((person) => sameName(person.full_name, fullName))
    ) {
      quality.responsiblePersons.kept++;
      return [];
    }
    if (empty(values.jobTitle)) block(`responsiblePersons.${index}.jobTitle`, 'missing');
    const roles = Array.isArray(values.roles) ? (values.roles as string[]) : [];
    const workplace =
      reference(values.workplace, item.workplace.id) === null && item.workplace.name === null
        ? {}
        : workplaceReference(
            reference(values.workplace, item.workplace.id),
            `responsiblePersons.${index}.workplace`,
            true
          );
    const employee = employeeReference(
      values.employee,
      fullName,
      `responsiblePersons.${index}.employee`,
      roles.includes('workers_representative')
    );
    return [
      dropEmpty({
        ...employee,
        ...(workplace ?? {}),
        full_name: values.fullName,
        job_title: values.jobTitle,
        roles,
      }),
    ];
  });
}

function fireEquipmentOf(
  ctx: PayloadContext,
  {
    workplaces,
    workplaceKeys,
    inactiveOffices,
    workplaceReference,
    atInactiveOffice,
  }: ReturnType<typeof workplacesOf>
) {
  const { proposal, changes, block, included } = ctx;
  const notCounted = new Set<string>();
  for (const count of proposal.fireEquipmentCounts) {
    // A workplace left out, or an office with no activity, takes none of these means, so which
    // file counts them right is not asked.
    if (
      count.workplace.id !== null &&
      (inactiveOffices.has(count.workplace.id) || !workplaceKeys.has(count.workplace.id))
    ) {
      for (const each of count.options) for (const id of each.equipmentIds) notCounted.add(id);
      continue;
    }
    const path = fireEquipmentCountPath(count.id);
    const option = changes.fields[path]?.option;
    const chosen = option === undefined ? undefined : count.options[option];
    if (!chosen) block(path, 'choice');
    for (const each of count.options) {
      if (each !== chosen) for (const id of each.equipmentIds) notCounted.add(id);
    }
  }
  const sites = new Map(workplaces.map((row) => [row.key, row]));
  function reviewEquipment(item: Proposal['fireEquipment'][number], values: Row, id: string) {
    const site = sites.get(id);
    const parsed = proposedFireEquipmentSchema.safeParse({
      ...item,
      ...values,
      id: item.id,
      sources: item.sources,
      workplace: { id: site?.id ?? id, name: item.workplace.name ?? site?.name ?? null },
    });
    if (!parsed.success) return null;
    return {
      ...parsed.data,
      siteConfirmed: values.workplace !== undefined,
      address: typeof site?.address_line === 'string' ? site.address_line : null,
    };
  }
  // A tick kept from before the member chose another file's count would add its units again.
  const selected = included('fireEquipment', proposedIncluded, {
    leftOut: (item) => notCounted.has(item.id),
  }).flatMap(({ item, index, values }) => {
    const id = reference(values.workplace, item.workplace.id);
    const workplace = workplaceReference(id, `fireEquipment.${index}.workplace`, true);
    if (!id || !workplace || atInactiveOffice(workplace)) return [];
    const reviewed = reviewEquipment(item, values, id);
    if (!reviewed) {
      block(`fireEquipment.${index}`, 'invalid');
      return [];
    }
    return [{ workplace, index, reviewed }];
  });
  const omitted = proposal.fireEquipment.flatMap((item) => {
    const change = changes.items[item.id];
    if (change?.included !== false || !proposedIncluded(item) || notCounted.has(item.id)) return [];
    const id = reference(change.values?.workplace, item.workplace.id);
    if (!id || inactiveOffices.has(id)) return [];
    if (!sites.has(id) && !ctx.existing.workplaces.some((w) => w.id === id)) return [];
    const reviewed = reviewEquipment(item, change.values ?? {}, id);
    return reviewed ? [reviewed] : [];
  });
  const conflicts = equipmentConflicts(
    selected.map((row) => row.reviewed),
    omitted
  );
  return selected.flatMap(({ workplace, index, reviewed: values }) => {
    const field = conflicts.get(values.id);
    if (field) {
      block(`fireEquipment.${index}.${field}`, 'choice');
      return [];
    }
    const count = typeof values.count === 'number' && values.count >= 1 ? values.count : 1;
    const unit = dropEmpty({
      ...workplace,
      kind: values.kind,
      agent: values.agent,
      capacity: values.capacity,
      wheeled: values.wheeled,
      location: values.room,
    });
    return Array.from({ length: Math.min(count, 999) }, () => ({ ...unit }));
  });
}

function markUnequippedPositions({
  jobPositions,
  positionValues,
  equipment,
}: ReturnType<typeof positionsOf>) {
  // A post's decision that it needs no equipment goes only where none of its entries is written,
  // since an entry decides that it needs some.
  const equippedPositions = new Set(
    equipment.map((row) => String(row.job_position_key ?? row.job_position_id))
  );
  for (const [index, row] of jobPositions.entries()) {
    const { values } = positionValues[index]!;
    if (
      values.needsProtectiveEquipment === false &&
      !equippedPositions.has(String(row.key)) &&
      !(row.id !== undefined && equippedPositions.has(String(row.id)))
    ) {
      row.needs_protective_equipment = false;
    }
  }
}

function fireInstallationsOf(
  ctx: PayloadContext,
  { workplaceReference, atInactiveOffice }: ReturnType<typeof workplacesOf>
) {
  const { included } = ctx;
  return included('fireInstallations').flatMap(({ item, index, values }) => {
    const workplace = workplaceReference(
      reference(values.workplace, item.workplace.id),
      `fireInstallations.${index}.workplace`,
      true
    );
    if (!workplace || atInactiveOffice(workplace)) return [];
    return [dropEmpty({ ...workplace, kind: values.kind, description: values.description })];
  });
}

function countRenamedPositions(ctx: PayloadContext, jobPositions: Row[]) {
  const { existing, intoExistingClient, quality } = ctx;
  if (intoExistingClient) {
    for (const row of jobPositions) {
      const known = row.id
        ? existing.jobPositions.find((position) => position.id === row.id)
        : existing.jobPositions.find(
            (position) => foldText(position.name) === foldText(String(row.name))
          );
      if (
        known &&
        !row.id &&
        !empty(row.name) &&
        foldText(known.name) !== foldText(String(row.name))
      ) {
        quality.jobPositions.kept++;
      }
    }
  }
}

function schedulesAndSubstances(
  ctx: PayloadContext,
  fields: ReturnType<typeof clientFields>,
  jobPositions: Row[]
) {
  const { proposal, existing, intoExistingClient, block, quality, included } = ctx;
  const { client, clientReplace, fireSafety, fireReplace, existingFire, applyField } = fields;
  const withPosts = staffCategoriesWithPosts(
    postsAfterImport(
      intoExistingClient
        ? existing.jobPositions.map((position) => ({
            id: position.id,
            name: position.name,
            staffCategory: (position.staff_category ?? 'execution') as StaffCategory,
          }))
        : [],
      jobPositions.map((row) => ({
        name: String(row.name ?? ''),
        staffCategory: (row.staff_category ?? null) as StaffCategory | null,
        existingId: row.id as string | undefined,
        replacesCategory: (row.replace as string[] | undefined)?.includes('staff_category'),
      }))
    )
  );
  // A category without kept posts has no training, so what the documents give for it is neither
  // written nor waited for.
  for (const entry of fieldsOf(proposal)) {
    const interval = intervalPaths[entry.path];
    if (interval && withPosts.includes(interval.category)) applyField(entry);
  }
  if (clientReplace.length) client.replace = clientReplace;
  if (fireReplace.length) fireSafety.replace = fireReplace;
  const inForce = (row: Row, current: Row | null, replaced: string[], column: string) =>
    row[column] !== undefined &&
    (!intoExistingClient || empty(current?.[column]) || replaced.includes(column))
      ? row[column]
      : intoExistingClient
        ? current?.[column]
        : undefined;
  // `clients` and `client_fire_safety` refuse a last day before the first.
  for (const [group, row, current, replaced] of [
    ['trainingSchedule', client, existing.client, clientReplace],
    ['fireSafety', fireSafety, existing.fireSafety, fireReplace],
  ] as const) {
    const from = inForce(row, current, replaced, 'training_day_from');
    const to = inForce(row, current, replaced, 'training_day_to');
    if (typeof from === 'number' && typeof to === 'number' && from > to) {
      block(`${group}.trainingDayTo`, 'invalid');
    }
  }
  // `fire_substances` takes a row only under "listed", and `client_fire_safety` refuses "none"
  // while rows exist; a name the client lists already is not listed twice (ADR 041).
  const substancesState = inForce(fireSafety, existingFire, fireReplace, 'substances_state');
  if (intoExistingClient && substancesState === 'none' && existing.substances.length > 0) {
    block(substancesStatePath, 'invalid');
  }
  const listedNames = new Set(existing.substances.map((substance) => foldText(substance.name)));
  // A name waits for a fix only where it is written.
  const listed = substancesState === 'listed';
  const fireSubstances = included('substances', proposedIncluded, { blocks: listed }).flatMap(
    ({ index, values }) => {
      if (!listed) return [];
      const name = String(values.name ?? '').trim();
      if (!substanceNameAllowed(name)) block(`substances.${index}.name`, 'invalid');
      if (listedNames.has(foldText(name))) {
        if (intoExistingClient) quality.substances.kept++;
        return [];
      }
      listedNames.add(foldText(name));
      return [{ name }];
    }
  );

  const fireScheduleStarts = !(
    intoExistingClient && scheduleColumns.some((column) => !empty(existing.fireSafety?.[column]))
  );
  for (const [domain, row, current] of [
    ['ssm', client, existing.client],
    ['su', fireSafety, existing.fireSafety],
  ] as const) {
    for (const category of withPosts) {
      const column = intervalColumns[category];
      if (row[column] !== undefined || (intoExistingClient && !empty(current?.[column]))) continue;
      const { months } = importedTrainingInterval({
        domain,
        category,
        hasPosts: true,
        settled: null,
      });
      row[column] = months;
      // Nobody read it in the documents, so it is written only once the member confirms it.
      block(intervalPathOf(domain, category), 'choice');
    }
  }
  if (fireScheduleStarts && scheduleColumns.some((column) => fireSafety[column] !== undefined)) {
    const number = (value: unknown) => (typeof value === 'number' ? value : null);
    const occupational = (column: string) =>
      number(inForce(client, existing.client, clientReplace, column));
    const fills = fireScheduleStartFills(
      {
        periodicTrainingHours: number(fireSafety.periodic_training_hours),
        trainingFirstMonth: number(fireSafety.training_first_month),
        trainingDayFrom: number(fireSafety.training_day_from),
        trainingDayTo: number(fireSafety.training_day_to),
      },
      {
        trainingFirstMonth: occupational('training_first_month'),
        trainingDayFrom: occupational('training_day_from'),
        trainingDayTo: occupational('training_day_to'),
      }
    );
    for (const [field, column] of [
      ['periodicTrainingHours', 'periodic_training_hours'],
      ['trainingFirstMonth', 'training_first_month'],
      ['trainingDayFrom', 'training_day_from'],
      ['trainingDayTo', 'training_day_to'],
    ] as const) {
      if (fills[field] !== undefined) fireSafety[column] = fills[field];
    }
  }
  // An existing client's exclusion would otherwise keep the interval out (apply_client_import).
  if (intoExistingClient) {
    for (const category of withPosts) {
      const column = intervalColumns[category];
      const excluded = existing.client?.[column.replace('interval_months', 'not_applicable')];
      if (client[column] === undefined || excluded !== true) continue;
      const replace = (client.replace as string[] | undefined) ?? [];
      if (!replace.includes(column)) client.replace = [...replace, column];
    }
  }
  return fireSubstances;
}

/**
 * The proposal with the member's changes, shaped as `apply_client_import` takes it (ADR 030,
 * docs/data-model.md), and what keeps it from being confirmed.
 */
export function toClientPayload(input: PayloadInput): Mapping {
  const ctx = payloadContext(input);
  const fields = clientFields(ctx);
  const workplaces = workplacesOf(ctx);
  const positions = positionsOf(ctx);
  const employees = employeesOf(ctx, positions);
  const responsiblePersons = responsiblePersonsOf(ctx, workplaces, employees);
  const fireEquipment = fireEquipmentOf(ctx, workplaces);
  markUnequippedPositions(positions);
  const fireInstallations = fireInstallationsOf(ctx, workplaces);
  countRenamedPositions(ctx, positions.jobPositions);
  const fireSubstances = schedulesAndSubstances(ctx, fields, positions.jobPositions);
  const { client, fireSafety } = fields;

  const payload: ClientImportPayload = {
    client,
    workplaces: workplaces.workplaces,
    job_positions: positions.jobPositions,
    equipment: positions.equipment,
    employees: employees.employees,
    responsible_persons: responsiblePersons,
    fire_equipment: fireEquipment,
    fire_installations: fireInstallations,
    fire_substances: fireSubstances,
    quality: ctx.quality,
  };
  if (Object.keys(fireSafety).length > 0) payload.fire_safety = fireSafety;
  return { payload, blockers: ctx.blockers };
}

function dropEmpty(row: Row): Row {
  return Object.fromEntries(
    Object.entries(row).filter(([, value]) => !empty(value) || value === false)
  );
}
