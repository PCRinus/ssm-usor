import {
  countyCodeSchema,
  countyNames,
  decodeCnp,
  type WorkAccidentDocumentWarning,
  workerFactsPatchSchema,
} from '@ssm-usor/contracts';
import type { WorkAccidentDocumentContext } from '@ssm-usor/document-engine';

import type { Database } from '../../database.types';
import { type DataClient, everyRow, fromDatabaseError } from '../../lib/db';
import { romanianDay } from '../../lib/romanian';
import { toWorkerFacts, workerFactColumns } from '../employees/worker-facts';
import type { CaseDetailRow } from './cases';

const workerColumns =
  `id, first_name, last_name, cnp, birth_date, birth_place, home_address, employee_number,
  job_title, qualification, authorizations, hired_at, client_workplaces(name), ${workerFactColumns}` as const;

function workers(db: DataClient, clientId: string, ids: string[]) {
  return db.from('employees').select(workerColumns).eq('client_id', clientId).in('id', ids);
}

type Worker = NonNullable<Awaited<ReturnType<typeof workers>>['data']>[number];
type Victim = CaseDetailRow['work_accident_victims'][number];
export type Statement = Database['public']['Tables']['work_accident_statements']['Row'];
type Employer = WorkAccidentDocumentContext['client'];

const timeInRomania = new Intl.DateTimeFormat('ro-RO', {
  timeZone: 'Europe/Bucharest',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function countyName(code: string | null) {
  const parsed = countyCodeSchema.safeParse(code);
  return parsed.success ? countyNames[parsed.data] : null;
}

const address = (place: {
  address_line: string | null;
  locality: string | null;
  county_code: string | null;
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
  ssmAuthorization: null,
});

function birthDate(worker: Worker | undefined, outsideCnp: string | null) {
  const cnp = worker?.cnp ?? outsideCnp;
  return worker?.birth_date ?? (cnp ? decodeCnp(cnp).birthDate : null);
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
    workplaceSince: null,
    workplace: worker?.client_workplaces?.name ?? null,
    domicile: worker?.home_address ?? null,
    lastTrainingOn,
    authorization: worker?.authorizations ?? null,
    consequence: victim.consequence,
    injury: null,
    hospital: null,
    diedAt: null,
    invalidityDecision: null,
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
  const identity = statement.id_document_type;
  return {
    pageCount: null,
    takenOn: statement.filed_at ? romanianDay(statement.filed_at) : null,
    takenBy: certifier,
    badge: worker?.employee_number ?? null,
    workplace: worker?.client_workplaces?.name ?? null,
    workplaceAddress: null,
    involved: null,
    text: statement.statement_text,
    certifiedBy: certifier,
    declarant: {
      firstName: worker?.first_name ?? '',
      lastName: worker?.last_name ?? statement.outside_name ?? '',
      fatherFirstName: statement.parent_one_first_name,
      motherFirstName: statement.parent_two_first_name,
      birthLocality: worker?.birth_place ?? null,
      birthCounty: null,
      birthDate: birthDate(worker, null),
      domicile: worker?.home_address
        ? {
            county: null,
            locality: null,
            sector: null,
            street: worker.home_address,
            number: null,
            block: null,
            entrance: null,
            floor: null,
            apartment: null,
          }
        : null,
      identityDocument: identity
        ? {
            type: identity,
            series: statement.id_document_series,
            number: statement.id_document_number,
            issuedBy: statement.id_document_issuer,
            issuedOn: statement.id_document_issued_on,
          }
        : null,
      cnp: worker?.cnp ?? null,
      profession: worker?.qualification ?? null,
      employer: statement.outside_employer_name ?? clientName,
      employedSince: worker?.hired_at ?? null,
      jobTitle: worker?.job_title ?? null,
    },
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
  const date = romanianDay(accident.occurred_at);
  const [client, organization, workplace, people, members, training] = await Promise.all([
    db
      .from('clients')
      .select(
        'legal_name, cui, caen_code, trade_register_number, address_line, locality, county_code, contact_phone, legal_representative_name, legal_representative_role'
      )
      .eq('id', accident.client_id)
      .single(),
    db.from('organizations').select('name, legal_name').eq('id', accident.organization_id).single(),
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
              .lte('trainings.held_on', date)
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
  const eventWorkplace = workplace?.data;
  const eventPlace = eventWorkplace ? address(eventWorkplace) : accident.outside_address;
  const communication = [...accident.work_accident_sendings]
    .filter((sending) => sending.step === 'communication')
    .sort((a, b) => a.sent_on.localeCompare(b.sent_on))[0];

  const caseEmployer: Employer = {
    legalName: clientName,
    address: address(client.data),
    phone: client.data.contact_phone,
    cui: client.data.cui,
    registrationNumber: client.data.trade_register_number,
    caen: client.data.caen_code,
    representativeName: client.data.legal_representative_name,
    representativeRole: client.data.legal_representative_role,
    ssmAuthorization: null,
  };
  const placeOwner =
    accident.outside_company_name && accident.outside_company_name !== clientName
      ? {
          ...unnamedEmployer(accident.outside_company_name),
          address: accident.outside_address,
          caen: accident.unit_caen,
        }
      : null;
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
    branding: true,
    organization: { legalName: organizationName },
    client: caseEmployer,
    route: accident.route_override ?? accident.suggested_route,
    appointingEmployer,
    event: {
      kind: accident.kind,
      date,
      time: timeInRomania.format(new Date(accident.occurred_at)),
      county: eventWorkplace ? countyName(eventWorkplace.county_code) : null,
      locality: eventWorkplace?.locality ?? null,
      place: {
        name: eventWorkplace?.name ?? null,
        address: eventPlace,
        exactPlace: accident.exact_place,
      },
      placeOwner,
      description: accident.description,
    },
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
      decisionNumber: null,
      decisionDate: null,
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
      number: null,
      date: communication?.sent_on ?? null,
      communicatorName: null,
      communicatorRole: null,
    },
    report: {
      number: null,
      date: null,
      firstInvestigators: null,
      from: null,
      to: accident.investigation_ended_on,
      where: null,
      extensionReasons: null,
      place: [accident.exact_place, eventPlace].filter(Boolean).join(', ') || null,
      equipment: null,
      circumstances: null,
      howItHappened: accident.description,
      consequences: null,
      cause: null,
      otherCauses: null,
      otherFindings: null,
      responsible: null,
      sanctionProposals: null,
      criminalProposals: null,
      workAccident:
        accident.ending === 'not_work_accident'
          ? false
          : accident.ending === 'registered'
            ? true
            : null,
      character: null,
      registration: null,
      measures: [],
      reportingDeadline: null,
      copies: null,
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
