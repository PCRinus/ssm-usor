import type { StatementDeclaredField } from '@ssm-usor/contracts';
import {
  buildWorkAccidentDocumentData,
  type WorkAccidentDocumentContext,
  workAccidentTypeKeys,
} from '@ssm-usor/document-engine';

import type { Database } from '../../database.types';
import type { AdminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import { sha256 } from '../../lib/hash';
import { romanianDay, romanianTime } from '../../lib/romanian';
import { mergeBuiltIn } from '../../lib/templates';
import { address, countyName, splitName, statementDeclarant } from './document-context';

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

export function blankDeclaredFields(row: LoadedStatement) {
  const facts = statementDeclarant(row, row.employees, '');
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

/**
 * What the statement prints when the declarant signs it, kept with the signature: the typed copy
 * is drawn from it, so later edits to the worker or the case never change what was declared.
 */
export function statementContext(row: LoadedStatement): WorkAccidentDocumentContext {
  const accident = row.work_accident_cases;
  const client = accident.clients;
  const place = accident.client_workplaces;
  const county = countyName(place?.county_code ?? null);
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
    },
    event: {
      kind: accident.kind,
      date: romanianDay(accident.occurred_at),
      time: romanianTime(accident.occurred_at),
      county,
      locality: place?.locality ?? null,
      place: {
        name: place?.name ?? accident.outside_company_name,
        address: place ? address(place) : accident.outside_address,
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
        lastTrainingOn: null,
        authorization: null,
        consequence: 'unknown',
      };
    }),
    commission: {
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
      declarant: statementDeclarant(row, row.employees, client.legal_name),
      takenOn: null,
      takenBy: null,
      pageCount: row.page_count,
      workplace: null,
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
