import type { CountyCode, StatementDeclaredField } from '@ssm-usor/contracts';
import {
  buildWorkAccidentDocumentData,
  type WorkAccidentDocumentContext,
  workAccidentTypeKeys,
} from '@ssm-usor/document-engine';

import type { Database } from '../../database';
import type { AdminClient } from '../../lib/admin-db';
import { printsBranding } from '../../lib/branding';
import { fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import { sha256 } from '../../lib/hash';
import { romanianDay } from '../../lib/romanian';
import { mergeBuiltIn } from '../../lib/templates';
import { caseFacts, splitName, statementDeclarant } from './document-context';

type StatementRow = Database['public']['Tables']['work_accident_statements']['Row'];

const statementColumns = `*,
  employees!work_accident_statements_employee(first_name, last_name, cnp, birth_date, birth_place,
    home_address, qualification, job_title, hired_at),
  work_accident_cases!work_accident_statements_case(id, kind, occurred_at, description, exact_place,
    outside_company_name, outside_address, unit_caen, suggested_route, route_override,
    client_workplaces!work_accident_cases_workplace_in_client(name, address_line, locality, county_code),
    work_accident_victims(id, outside_name, employees(first_name, last_name)),
    work_accident_commission_members(name, job_title, role, sort_order, user_id),
    clients!work_accident_cases_client_in_organization(legal_name, cui, caen_code, trade_register_number,
      address_line, locality, county_code, contact_phone, legal_representative_name,
      legal_representative_role))`;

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
  } | null;
  work_accident_cases: Parameters<typeof caseFacts>[0] & {
    id: string;
    client_workplaces: (Workplace & { county_code: CountyCode | null }) | null;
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
    clients: Parameters<typeof caseFacts>[1];
  };
  organizationName: string;
  branding: boolean;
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
    .select('name, prints_branding')
    .eq('id', data.organization_id)
    .single();
  if (organization.error) throw fromDatabaseError(organization.error, 'read organization name');
  const loaded = data as unknown as Omit<LoadedStatement, 'organizationName' | 'branding'>;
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
  return {
    ...loaded,
    organizationName: organization.data.name,
    branding: printsBranding(organization.data),
  };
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
  return {
    branding: row.branding,
    organization: { legalName: row.organizationName },
    ...caseFacts(accident, client, accident.client_workplaces),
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
      text: row.statement_text,
      certifiedBy: null,
    },
  };
}

/**
 * The art. 134 declaration prints who declares and what, so its snapshot keeps nothing of annex
 * 14's identity boxes; it is dated the day it is signed.
 */
export function declarationContext(row: LoadedStatement, on: Date): WorkAccidentDocumentContext {
  const printed = statementContext(row);
  const declarant = printed.statement!.declarant;
  return {
    ...printed,
    statement: {
      ...printed.statement!,
      declarant: {
        lastName: declarant.lastName,
        firstName: declarant.firstName,
        fatherFirstName: null,
        motherFirstName: null,
        birthLocality: null,
        birthCounty: null,
        birthDate: null,
        domicile: null,
        identityDocument: null,
        cnp: null,
        profession: null,
        employer: declarant.employer,
        employedSince: null,
        jobTitle: declarant.jobTitle,
      },
      takenOn: romanianDay(on),
    },
  };
}

type CaseDocumentType =
  | typeof workAccidentTypeKeys.statement
  | typeof workAccidentTypeKeys.statementCopy
  | typeof workAccidentTypeKeys.medicalDeclaration;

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
    type === workAccidentTypeKeys.statementCopy ? 'statement copy' : 'statement'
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
