import {
  type CountyCode,
  countyCodeSchema,
  countyNames,
  decodeCnp,
  type StatementDeclaredDetails,
  type StatementDeclaredField,
  statementFieldCanBeOmitted,
  type WorkAccidentDocumentWarning,
  workerFactsPatchSchema,
} from '@ssm-usor/contracts';
import {
  type DeclarantFacts,
  notApplicableMark,
  type WorkAccidentDocumentContext,
} from '@ssm-usor/document-engine';

import type { Database } from '../../database';
import { printsBranding } from '../../lib/branding';
import { type DataClient, everyRow, fromDatabaseError } from '../../lib/db';
import { romanianDay, romanianTime } from '../../lib/romanian';
import { toWorkerFacts, workerFactColumns } from '../employees/worker-facts';
import type { CaseDetailRow } from './cases';

const workerColumns = `id, first_name, last_name, cnp, birth_date, birth_place, home_address,
  job_title, qualification, authorizations, hired_at, client_workplaces(name), ${workerFactColumns}` as const;

function workers(db: DataClient, clientId: string, ids: string[]) {
  return db.from('employees').select(workerColumns).eq('client_id', clientId).in('id', ids);
}

type Worker = NonNullable<Awaited<ReturnType<typeof workers>>['data']>[number];
type Victim = CaseDetailRow['work_accident_victims'][number];
export type Statement = Database['public']['Tables']['work_accident_statements']['Row'];
type Employer = WorkAccidentDocumentContext['client'];

export function countyName(code: string | null) {
  const parsed = countyCodeSchema.safeParse(code);
  return parsed.success ? countyNames[parsed.data] : null;
}

export const address = (place: {
  address_line: string | null;
  locality: string | null;
  county_code: CountyCode | null;
}) =>
  [place.address_line, place.locality, countyName(place.county_code)].filter(Boolean).join(', ') ||
  null;

const unnamedEmployer = (name: string): Employer => ({
  legalName: name,
  address: null,
  phone: null,
  cui: null,
  registrationNumber: null,
  caen: null,
  representativeName: null,
  representativeRole: null,
});

type CaseClient = {
  legal_name: string;
  cui: string;
  caen_code: string | null;
  trade_register_number: string | null;
  address_line: string | null;
  locality: string | null;
  county_code: CountyCode | null;
  contact_phone: string | null;
  legal_representative_name: string | null;
  legal_representative_role: string | null;
};
type CasePlace = {
  name: string;
  address_line: string | null;
  locality: string | null;
  county_code: CountyCode | null;
};
type CaseEvent = Pick<
  CaseDetailRow,
  | 'kind'
  | 'occurred_at'
  | 'description'
  | 'exact_place'
  | 'outside_company_name'
  | 'outside_address'
  | 'unit_caen'
  | 'route_override'
  | 'suggested_route'
>;

export function caseFacts(accident: CaseEvent, client: CaseClient, workplace: CasePlace | null) {
  const employer: Employer = {
    legalName: client.legal_name,
    address: address(client),
    phone: client.contact_phone,
    cui: client.cui,
    registrationNumber: client.trade_register_number,
    caen: client.caen_code,
    representativeName: client.legal_representative_name,
    representativeRole: client.legal_representative_role,
  };
  const placeOwner =
    accident.outside_company_name && accident.outside_company_name !== client.legal_name
      ? {
          ...unnamedEmployer(accident.outside_company_name),
          address: accident.outside_address,
          caen: accident.unit_caen,
        }
      : null;
  const event: WorkAccidentDocumentContext['event'] = {
    kind: accident.kind,
    date: romanianDay(accident.occurred_at),
    time: romanianTime(accident.occurred_at),
    county: workplace ? countyName(workplace.county_code) : null,
    locality: workplace?.locality ?? null,
    place: {
      name: workplace?.name ?? null,
      address: workplace ? address(workplace) : accident.outside_address,
      exactPlace: accident.exact_place,
    },
    placeOwner,
    description: accident.description,
  };
  return { route: accident.route_override ?? accident.suggested_route, client: employer, event };
}

function birthDate(worker: Worker | undefined, outsideCnp: string | null) {
  const cnp = worker?.cnp ?? outsideCnp;
  return worker?.birth_date ?? (cnp ? decodeCnp(cnp).birthDate : null);
}

type MissingWorkerFields = {
  cnp?: string;
  birthDate?: string;
  birthPlace?: string;
  homeAddress?: string;
  profession?: string;
};

type StatementWorker = Pick<
  Worker,
  | 'first_name'
  | 'last_name'
  | 'cnp'
  | 'birth_date'
  | 'birth_place'
  | 'home_address'
  | 'qualification'
  | 'job_title'
  | 'hired_at'
>;

export const splitName = (full: string) => {
  const words = full.trim().split(/\s+/);
  return { lastName: words.at(-1) ?? full, firstName: words.slice(0, -1).join(' ') };
};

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

export function statementDeclarant(
  statement: Statement,
  worker: StatementWorker | null | undefined,
  employer: string
): DeclarantFacts {
  const missing = (statement.missing_worker_fields ?? {}) as MissingWorkerFields;
  const declared = declaredDetailsOf(statement.declared_details);
  const absent = new Set(
    declared.notApplicable.filter((field) =>
      statementFieldCanBeOmitted(field, statement.id_document_type)
    )
  );
  const given = (field: StatementDeclaredField, value: string | null | undefined) =>
    absent.has(field) ? notApplicableMark : (value ?? null);
  const identity = statement.id_document_type
    ? {
        type: statement.id_document_type,
        series: statement.id_document_series,
        number: statement.id_document_number,
        issuedBy: given('idIssuer', statement.id_document_issuer),
        issuedOn: given('idIssuedOn', statement.id_document_issued_on),
      }
    : null;
  const name = worker
    ? { lastName: worker.last_name, firstName: worker.first_name }
    : splitName(statement.outside_name ?? '');
  const homeAddress = worker?.home_address ?? missing.homeAddress ?? null;
  const { domicile } = declared;
  const declaredDomicile =
    Object.values(domicile).some(Boolean) ||
    ['domicileCounty', 'domicileLocality', 'domicileStreet'].some((field) =>
      absent.has(field as StatementDeclaredField)
    );
  const cnp = worker?.cnp ?? missing.cnp ?? null;
  return {
    ...name,
    fatherFirstName: given('parentOne', statement.parent_one_first_name),
    motherFirstName: given('parentTwo', statement.parent_two_first_name),
    birthLocality: given('birthPlace', worker?.birth_place ?? missing.birthPlace),
    birthCounty: given('birthCounty', declared.birthCounty),
    birthDate: worker?.birth_date ?? missing.birthDate ?? (cnp ? decodeCnp(cnp).birthDate : null),
    // A blank form, or a declarant who filled no domicile box, prints the worker's one line.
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
    cnp,
    profession: given('profession', worker?.qualification ?? missing.profession),
    employer: worker ? employer : statement.outside_employer_name,
    employedSince: worker?.hired_at ?? null,
    jobTitle: worker?.job_title ?? null,
  };
}

export function mapWorkAccidentVictim(
  victim: Victim,
  worker: Worker | undefined,
  clientName: string,
  lastTrainingOn: string | null,
  warnings: WorkAccidentDocumentWarning[] = []
): WorkAccidentDocumentContext['victims'][number] {
  const overrides = workerFactsPatchSchema.safeParse(victim.worker_facts_override);
  if (!overrides.success) {
    console.warn('Invalid work accident worker facts override', { victimId: victim.id });
    warnings.push({
      code: 'invalid_worker_facts_override',
      victimId: victim.id,
      message: 'Datele lucrătorului introduse pentru acest caz nu au putut fi folosite.',
    });
  }
  const facts = { ...toWorkerFacts(worker), ...(overrides.data ?? {}) };
  return {
    firstName: worker?.first_name ?? '',
    lastName: worker?.last_name ?? victim.outside_name ?? '',
    employerName: victim.outside_employer_name ?? clientName,
    registeredBy: victim.registering_employer_name ?? clientName,
    birthDate: birthDate(worker, victim.outside_cnp),
    citizenship: facts.citizenship,
    maritalStatus: facts.maritalStatus,
    childrenInCare: facts.childrenInCare,
    minorChildren: facts.minorChildrenInCare,
    otherDependants: facts.otherDependants,
    occupation: worker?.job_title ?? null,
    baseProfession: worker?.qualification ?? null,
    corCode: facts.corCode,
    firstEmployedOn: facts.firstEmploymentOn,
    occupationSince: facts.occupationStartedOn,
    workplace: worker?.client_workplaces?.name ?? null,
    domicile: worker?.home_address ?? null,
    lastTrainingOn,
    authorization: worker?.authorizations ?? null,
    consequence: victim.consequence,
  };
}

export async function readAccidentStatements(db: DataClient, accident: CaseDetailRow) {
  const { data, error } = await db
    .from('work_accident_statements')
    .select('*')
    .eq('case_id', accident.id)
    .eq('client_id', accident.client_id)
    .order('requested_at')
    .order('id');
  if (error) throw fromDatabaseError(error, 'read accident statements for documents');
  return data;
}

function statementFacts(
  statement: Statement,
  worker: Worker | undefined,
  certifier: string | null,
  clientName: string
): NonNullable<WorkAccidentDocumentContext['statement']> {
  return {
    pageCount: null,
    takenOn: statement.filed_at ? romanianDay(statement.filed_at) : null,
    takenBy: certifier,
    text: statement.statement_text,
    certifiedBy: certifier,
    declarant: statementDeclarant(statement, worker, clientName),
  };
}

export async function loadWorkAccidentDocumentContext(
  db: DataClient,
  accident: CaseDetailRow,
  statement?: Statement,
  warnings: WorkAccidentDocumentWarning[] = []
): Promise<WorkAccidentDocumentContext> {
  const employeeIds = [
    ...new Set([
      ...accident.work_accident_victims.flatMap((victim) =>
        victim.employee_id ? [victim.employee_id] : []
      ),
      ...(statement?.employee_id ? [statement.employee_id] : []),
    ]),
  ];
  const day = romanianDay(accident.occurred_at);
  const [client, organization, workplace, people, members, training] = await Promise.all([
    db
      .from('clients')
      .select(
        'legal_name, cui, caen_code, trade_register_number, address_line, locality, county_code, contact_phone, legal_representative_name, legal_representative_role'
      )
      .eq('id', accident.client_id)
      .single(),
    db
      .from('organizations')
      .select('name, legal_name, prints_branding')
      .eq('id', accident.organization_id)
      .single(),
    accident.workplace_id
      ? db
          .from('client_workplaces')
          .select('name, address_line, locality, county_code')
          .eq('id', accident.workplace_id)
          .eq('client_id', accident.client_id)
          .maybeSingle()
      : null,
    employeeIds.length ? workers(db, accident.client_id, employeeIds) : null,
    accident.work_accident_commission_members.some((member) => member.user_id) ||
    statement?.filed_by
      ? db.rpc('organization_member_list')
      : null,
    employeeIds.length
      ? everyRow(
          (from, to) =>
            db
              .from('training_records')
              .select('employee_id, trainings!inner(held_on)')
              .eq('client_id', accident.client_id)
              .in('employee_id', employeeIds)
              .eq('trainings.domain', 'ssm')
              .lte('trainings.held_on', day)
              .order('id')
              .range(from, to),
          'read accident training dates'
        )
      : [],
  ]);
  for (const result of [client, organization, workplace, people, members]) {
    if (result?.error) throw fromDatabaseError(result.error, 'read accident document facts');
  }
  if (!client.data || !organization.data) throw new Error('Missing accident document owner');

  const clientName = client.data.legal_name;
  const organizationName = organization.data.legal_name ?? organization.data.name;
  const peopleById = new Map(people?.data?.map((row) => [row.id, row]));
  const memberById = new Map(members?.data?.map((row) => [row.user_id, row]));
  const latestTraining = new Map<string, string>();
  for (const record of training) {
    const heldOn = record.trainings.held_on;
    if (heldOn && heldOn > (latestTraining.get(record.employee_id) ?? '')) {
      latestTraining.set(record.employee_id, heldOn);
    }
  }
  const {
    route,
    client: caseEmployer,
    event,
  } = caseFacts(accident, client.data, workplace?.data ?? null);
  const { placeOwner } = event;
  const communication = [...accident.work_accident_sendings]
    .filter((sending) => sending.step === 'communication')
    .sort((a, b) => a.sent_on.localeCompare(b.sent_on))[0];

  const employers = new Set(
    accident.work_accident_victims.map((victim) => victim.outside_employer_name ?? clientName)
  );
  const [soleEmployer] = employers;
  const appointingEmployer =
    employers.size > 1
      ? (placeOwner ?? caseEmployer)
      : soleEmployer && soleEmployer !== clientName
        ? placeOwner?.legalName === soleEmployer
          ? placeOwner
          : unnamedEmployer(soleEmployer)
        : caseEmployer;
  return {
    branding: printsBranding(organization.data),
    organization: { legalName: organizationName },
    client: caseEmployer,
    route,
    appointingEmployer,
    event,
    victims: accident.work_accident_victims.map((victim) => {
      const id = victim.employee_id ?? '';
      return mapWorkAccidentVictim(
        victim,
        peopleById.get(id),
        clientName,
        latestTraining.get(id) ?? null,
        warnings
      );
    }),
    commission: {
      members: [...accident.work_accident_commission_members]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((member) => {
          const person = memberById.get(member.user_id ?? '');
          return {
            name: member.name ?? person?.full_name ?? '',
            jobTitle: member.job_title ?? person?.professional_title ?? null,
            employer: member.user_id ? organizationName : '',
            chair: member.role === 'chair',
          };
        }),
    },
    communication: {
      date: communication?.sent_on ?? null,
    },
    report: {
      to: accident.investigation_ended_on,
      place: [accident.exact_place, event.place.address].filter(Boolean).join(', ') || null,
      howItHappened: accident.description,
      workAccident:
        accident.ending === 'not_work_accident'
          ? false
          : accident.ending === 'registered'
            ? true
            : null,
    },
    ...(statement
      ? {
          statement: statementFacts(
            statement,
            peopleById.get(statement.employee_id ?? ''),
            memberById.get(statement.filed_by ?? '')?.full_name ?? null,
            clientName
          ),
        }
      : {}),
  };
}
