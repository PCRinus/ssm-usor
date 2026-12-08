import {
  type CountyCode,
  countyNames,
  decodeCnp,
  type StatementDeclaredDetails,
  type StatementDeclaredField,
  statementFieldCanBeOmitted,
} from '@ssm-usor/contracts';
import {
  buildWorkAccidentDocumentData,
  type DeclarantFacts,
  notApplicableMark,
  type WorkAccidentDocumentContext,
  workAccidentTypeKeys,
} from '@ssm-usor/document-engine';

import type { Database } from '../../database.types';
import type { AdminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import { sha256 } from '../../lib/hash';
import { romanianDay } from '../../lib/romanian';
import { mergeBuiltIn } from '../../lib/templates';

type StatementRow = Database['public']['Tables']['work_accident_statements']['Row'];

const statementColumns = `*,
  employees!work_accident_statements_employee(first_name, last_name, cnp, birth_date, birth_place,
    home_address, qualification, job_title, hired_at,
    client_workplaces!employees_workplace_in_client(name, address_line, locality)),
  work_accident_cases!work_accident_statements_case(id, kind, occurred_at, description, exact_place,
    outside_company_name, outside_address, suggested_route, route_override,
    client_workplaces!work_accident_cases_workplace_in_client(name, address_line, locality, county_code),
    work_accident_victims(id, outside_name, employees(first_name, last_name)),
    work_accident_commission_members(name, job_title, role, sort_order, user_id),
    clients!work_accident_cases_client_in_organization(legal_name, cui, address_line, contact_phone,
      caen_code, legal_representative_name, legal_representative_role))`;

type Workplace = { name: string; address_line: string | null; locality: string | null };
export type LoadedStatement = StatementRow & {
  employees: {
    first_name: string;
    last_name: string;
    cnp: string | null;
    birth_date: string | null;
    birth_place: string | null;
    home_address: string | null;
    qualification: string | null;
    job_title: string;
    hired_at: string;
    client_workplaces: Workplace | null;
  } | null;
  work_accident_cases: {
    id: string;
    kind: WorkAccidentDocumentContext['event']['kind'];
    occurred_at: string;
    description: string;
    exact_place: string | null;
    outside_company_name: string | null;
    outside_address: string | null;
    suggested_route: WorkAccidentDocumentContext['route'];
    route_override: WorkAccidentDocumentContext['route'] | null;
    client_workplaces: (Workplace & { county_code: string | null }) | null;
    work_accident_victims: {
      id: string;
      outside_name: string | null;
      employees: { first_name: string; last_name: string } | null;
    }[];
    work_accident_commission_members: {
      name: string | null;
      job_title: string | null;
      role: string;
      sort_order: number;
      user_id: string | null;
    }[];
    clients: {
      legal_name: string;
      cui: string;
      address_line: string | null;
      contact_phone: string | null;
      caen_code: string | null;
      legal_representative_name: string | null;
      legal_representative_role: string | null;
    };
  };
  organizationName: string;
};

export async function loadStatement(admin: AdminClient, statementId: string) {
  const { data, error } = await admin
    .from('work_accident_statements')
    .select(statementColumns)
    .eq('id', statementId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'read accident statement for its document');
  if (!data) throw new ApiError('not_found', 'This statement does not exist.');
  const organization = await admin
    .from('organizations')
    .select('name')
    .eq('id', data.organization_id)
    .single();
  if (organization.error) throw fromDatabaseError(organization.error, 'read organization name');
  const loaded = data as unknown as Omit<LoadedStatement, 'organizationName'>;
  const teamIds = loaded.work_accident_cases.work_accident_commission_members.flatMap((member) =>
    member.user_id ? [member.user_id] : []
  );
  if (teamIds.length > 0) {
    const profiles = await admin
      .from('profiles')
      .select('user_id, full_name')
      .in('user_id', teamIds);
    if (profiles.error) throw fromDatabaseError(profiles.error, 'read commission member names');
    const names = new Map(profiles.data.map((profile) => [profile.user_id, profile.full_name]));
    for (const member of loaded.work_accident_cases.work_accident_commission_members) {
      if (member.user_id) member.name = names.get(member.user_id) ?? member.name;
    }
  }
  return { ...loaded, organizationName: organization.data.name };
}

export type MissingWorkerFields = {
  cnp?: string;
  birthDate?: string;
  birthPlace?: string;
  homeAddress?: string;
  profession?: string;
};

const splitName = (full: string) => {
  const words = full.trim().split(/\s+/);
  return { lastName: words.at(-1) ?? full, firstName: words.slice(0, -1).join(' ') };
};

const birthDateOf = (cnp: string | null | undefined) => (cnp ? decodeCnp(cnp).birthDate : null);

const joined = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(', ') || null;

const hourOf = (moment: string) =>
  new Intl.DateTimeFormat('en', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Bucharest',
  }).format(new Date(moment));

const noDomicile: StatementDeclaredDetails['domicile'] = {
  county: null,
  locality: null,
  sector: null,
  street: null,
  number: null,
  block: null,
  entrance: null,
  floor: null,
  apartment: null,
};

export function declaredDetailsOf(value: unknown): StatementDeclaredDetails {
  const kept = (value ?? {}) as Partial<StatementDeclaredDetails>;
  return {
    birthCounty: kept.birthCounty ?? null,
    domicile: { ...noDomicile, ...kept.domicile },
    notApplicable: kept.notApplicable ?? [],
  };
}

export function blankDeclaredFields(row: LoadedStatement) {
  const facts = declarantOf(row, '');
  const values: Partial<Record<StatementDeclaredField | 'idSeries', string | null | undefined>> = {
    parentOne: facts.fatherFirstName,
    parentTwo: facts.motherFirstName,
    ...(row.id_document_type === 'ci' && { idSeries: row.id_document_series }),
    idIssuer: facts.identityDocument?.issuedBy,
    idIssuedOn: facts.identityDocument?.issuedOn,
    birthPlace: facts.birthLocality,
    birthCounty: facts.birthCounty,
    domicileCounty: facts.domicile?.county,
    domicileLocality: facts.domicile?.locality,
    domicileStreet: facts.domicile?.street,
    profession: facts.profession,
  };
  return Object.entries(values)
    .filter(([, value]) => !value?.trim())
    .map(([field]) => field);
}

function declarantOf(row: LoadedStatement, employer: string): DeclarantFacts {
  const missing = (row.missing_worker_fields ?? {}) as MissingWorkerFields;
  const declared = declaredDetailsOf(row.declared_details);
  const absent = new Set(
    declared.notApplicable.filter((field) =>
      statementFieldCanBeOmitted(field, row.id_document_type)
    )
  );
  const given = (field: StatementDeclaredField, value: string | null | undefined) =>
    absent.has(field) ? notApplicableMark : (value ?? null);
  const worker = row.employees;
  const identity = row.id_document_type
    ? {
        type: row.id_document_type,
        series: row.id_document_series,
        number: row.id_document_number,
        issuedBy: given('idIssuer', row.id_document_issuer),
        issuedOn: given('idIssuedOn', row.id_document_issued_on),
      }
    : null;
  const name = worker
    ? { lastName: worker.last_name, firstName: worker.first_name }
    : splitName(row.outside_name ?? '');
  const homeAddress = worker?.home_address ?? missing.homeAddress ?? null;
  const { domicile } = declared;
  const declaredDomicile =
    Object.values(domicile).some(Boolean) ||
    ['domicileCounty', 'domicileLocality', 'domicileStreet'].some((field) =>
      absent.has(field as StatementDeclaredField)
    );
  return {
    ...name,
    fatherFirstName: given('parentOne', row.parent_one_first_name),
    motherFirstName: given('parentTwo', row.parent_two_first_name),
    birthLocality: given('birthPlace', worker?.birth_place ?? missing.birthPlace),
    birthCounty: given('birthCounty', declared.birthCounty),
    birthDate: worker?.birth_date ?? missing.birthDate ?? birthDateOf(worker?.cnp ?? missing.cnp),
    // Statements given before the declarant split their domicile print the worker's one line.
    domicile: declaredDomicile
      ? {
          ...domicile,
          county: given('domicileCounty', domicile.county),
          locality: given('domicileLocality', domicile.locality),
          street: given('domicileStreet', domicile.street),
        }
      : homeAddress
        ? { ...noDomicile, street: homeAddress }
        : null,
    identityDocument: identity,
    cnp: worker?.cnp ?? missing.cnp ?? null,
    profession: given('profession', worker?.qualification ?? missing.profession),
    employer: worker ? employer : row.outside_employer_name,
    employedSince: worker?.hired_at ?? null,
    jobTitle: worker?.job_title ?? null,
  };
}

/**
 * What the statement prints when the declarant signs it, kept with the signature: the typed copy
 * is drawn from it, so later edits to the worker or the case never change what was declared.
 */
export function statementContext(row: LoadedStatement): WorkAccidentDocumentContext {
  const accident = row.work_accident_cases;
  const client = accident.clients;
  const place = accident.client_workplaces;
  const county = place?.county_code ? (countyNames[place.county_code as CountyCode] ?? null) : null;
  return {
    branding: true,
    route: accident.route_override ?? accident.suggested_route,
    organization: { legalName: row.organizationName },
    client: {
      legalName: client.legal_name,
      address: client.address_line,
      phone: client.contact_phone,
      cui: client.cui,
      registrationNumber: null,
      caen: client.caen_code,
      representativeName: client.legal_representative_name,
      representativeRole: client.legal_representative_role,
      ssmAuthorization: null,
    },
    event: {
      kind: accident.kind,
      date: romanianDay(accident.occurred_at),
      time: hourOf(accident.occurred_at),
      county,
      locality: place?.locality ?? null,
      place: {
        name: place?.name ?? accident.outside_company_name,
        address: place
          ? joined(place.address_line, place.locality, county)
          : accident.outside_address,
        exactPlace: accident.exact_place,
      },
      placeOwner: null,
      description: accident.description,
    },
    victims: accident.work_accident_victims.map((victim) => {
      const name = victim.employees
        ? { lastName: victim.employees.last_name, firstName: victim.employees.first_name }
        : splitName(victim.outside_name ?? '');
      return {
        ...name,
        employerName: client.legal_name,
        registeredBy: client.legal_name,
        citizenship: null,
        birthDate: null,
        maritalStatus: null,
        childrenInCare: null,
        minorChildren: null,
        otherDependants: null,
        domicile: null,
        workplace: null,
        baseProfession: null,
        occupation: null,
        corCode: null,
        firstEmployedOn: null,
        occupationSince: null,
        workplaceSince: null,
        lastTrainingOn: null,
        authorization: null,
        consequence: 'unknown',
        injury: null,
        hospital: null,
        diedAt: null,
        invalidityDecision: null,
      };
    }),
    commission: {
      decisionNumber: null,
      decisionDate: null,
      members: [...accident.work_accident_commission_members]
        .sort((a, b) => a.sort_order - b.sort_order)
        .flatMap((member) =>
          member.name
            ? [
                {
                  name: member.name,
                  jobTitle: member.job_title,
                  employer: member.user_id ? row.organizationName : client.legal_name,
                  chair: member.role === 'chair',
                },
              ]
            : []
        ),
    },
    statement: {
      declarant: declarantOf(row, client.legal_name),
      takenOn: null,
      takenBy: null,
      badge: null,
      pageCount: row.page_count,
      workplace: null,
      workplaceAddress: null,
      involved: null,
      text: row.statement_text,
      certifiedBy: null,
    },
  };
}

type CaseDocumentType =
  typeof workAccidentTypeKeys.statement | typeof workAccidentTypeKeys.statementCopy;

/**
 * Drawn apart from the case documents: what a declarant signs is pinned by this digest and kept
 * with the signature, never as a draft revision someone could edit.
 */
export async function drawStatement(
  admin: AdminClient,
  readTemplate: (path: string) => Promise<Uint8Array>,
  context: WorkAccidentDocumentContext,
  type: CaseDocumentType
) {
  const data = buildWorkAccidentDocumentData(context);
  const merged = await mergeBuiltIn(
    admin,
    readTemplate,
    type,
    data,
    type === workAccidentTypeKeys.statement ? 'statement' : 'statement copy'
  );
  // The converted PDF differs on every conversion, so what is pinned is what goes into it.
  const digest = await sha256(
    new TextEncoder().encode(JSON.stringify({ template: merged.storagePath, data }))
  );
  return { docx: merged.bytes, digest };
}

export function copyContext(
  printed: WorkAccidentDocumentContext,
  input: { certifiedBy: string; takenOn: string | null }
): WorkAccidentDocumentContext {
  return {
    ...printed,
    statement: {
      ...printed.statement!,
      takenBy: input.certifiedBy,
      takenOn: input.takenOn,
      certifiedBy: input.certifiedBy,
    },
  };
}
