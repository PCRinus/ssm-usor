import {
  art15PointsByDocumentType,
  type ItmReportSemester,
  romanianCalendarDay,
  semesterDays,
  semesterInstants,
  workAccidentDocumentTypeKeys,
} from '@ssm-usor/contracts';

import { type DataClient, everyRow, fromDatabaseError } from '../../lib/db';
import {
  countyOf,
  type ItmReportSources,
  type ReportClient,
  type ReportOrganization,
} from './compute';

const countedTypeKeys = [
  ...Object.entries(art15PointsByDocumentType)
    .filter(([, points]) => points.length > 0)
    .map(([typeKey]) => typeKey),
  ...workAccidentDocumentTypeKeys,
];

const earliestFirst = { ascending: true } as const;

function clientsWithFirstWork(
  db: DataClient,
  lastDay: string,
  before: string,
  organizationId?: string
) {
  let query = db
    .from('clients')
    .select(
      `id, legal_name, caen_code, archived_at, address_line, locality, county_code,
      service_contracts(start_date, duration_months, renews_automatically),
      trainings!trainings_client_id_fkey(held_on),
      test_results!test_results_client_id_fkey(taken_on),
      work_accident_cases(occurred_at),
      client_documents!client_documents_client_id_fkey(work_accident_cases(deleting_at), document_revisions!inner(issued_at))`
    )
    .eq('stage', 'client');
  if (organizationId) query = query.eq('organization_id', organizationId);
  return query
    .eq('trainings.domain', 'ssm')
    .lte('trainings.held_on', lastDay)
    .order('held_on', { referencedTable: 'trainings', ...earliestFirst })
    .limit(1, { referencedTable: 'trainings' })
    .eq('test_results.domain', 'ssm')
    .lte('test_results.taken_on', lastDay)
    .order('taken_on', { referencedTable: 'test_results', ...earliestFirst })
    .limit(1, { referencedTable: 'test_results' })
    .is('work_accident_cases.deleting_at', null)
    .lt('work_accident_cases.occurred_at', before)
    .order('occurred_at', { referencedTable: 'work_accident_cases', ...earliestFirst })
    .limit(1, { referencedTable: 'work_accident_cases' })
    .in('client_documents.type_key', countedTypeKeys)
    .lt('client_documents.document_revisions.issued_at', before)
    .order('issued_at', {
      referencedTable: 'client_documents.document_revisions',
      ...earliestFirst,
    })
    .limit(1, { referencedTable: 'client_documents.document_revisions' })
    .order('id');
}

type ClientRow = NonNullable<Awaited<ReturnType<typeof clientsWithFirstWork>>['data']>[number];

function toReportClient(row: ClientRow): ReportClient {
  const moments = [
    row.work_accident_cases[0]?.occurred_at,
    ...row.client_documents
      .filter((document) => !document.work_accident_cases?.deleting_at)
      .map((document) => document.document_revisions[0]?.issued_at),
  ];
  const days = [
    row.trainings[0]?.held_on,
    row.test_results[0]?.taken_on,
    ...moments.map((moment) => (moment ? romanianCalendarDay(moment) : null)),
  ].filter((day) => typeof day === 'string');
  // An array: the composite key to clients hides that a client has one contract at most.
  const [contract] = row.service_contracts;
  return {
    id: row.id,
    legalName: row.legal_name,
    caenCode: row.caen_code,
    archivedAt: row.archived_at,
    office: {
      addressLine: row.address_line,
      locality: row.locality,
      countyCode: countyOf(row.county_code),
    },
    contract: contract
      ? {
          startDate: contract.start_date,
          durationMonths: contract.duration_months,
          renewsAutomatically: contract.renews_automatically,
        }
      : null,
    firstWorkOn: days.sort()[0] ?? null,
  };
}

const organizationColumns =
  'name, legal_name, county_code, locality, address_line, postal_code, phone, email, cui, trade_register_number, trade_register_date, authorization_certificate_number, authorization_certificate_date, legal_representative_name, legal_representative_role, head_of_service_name';

export async function loadItmReportOrganization(db: DataClient): Promise<ReportOrganization> {
  const { data, error } = await db.from('organizations').select(organizationColumns).single();
  if (error) throw fromDatabaseError(error, 'itm report: organization');
  return data;
}

async function loadMembers(db: DataClient, organizationId?: string) {
  if (!organizationId) {
    const { data, error } = await db.rpc('organization_member_list');
    if (error) throw fromDatabaseError(error, 'itm report: members');
    return data.flatMap((member) =>
      member.full_name ? [{ userId: member.user_id, fullName: member.full_name }] : []
    );
  }
  const { data: rows, error } = await db
    .from('organization_members')
    .select('user_id')
    .eq('organization_id', organizationId);
  if (error) throw fromDatabaseError(error, 'itm report: members');
  const ids = rows.map((row) => row.user_id);
  if (ids.length === 0) return [];
  const { data: profiles, error: profileError } = await db
    .from('profiles')
    .select('user_id, full_name')
    .in('user_id', ids);
  if (profileError) throw fromDatabaseError(profileError, 'itm report: member profiles');
  return profiles.flatMap((profile) =>
    profile.full_name ? [{ userId: profile.user_id, fullName: profile.full_name }] : []
  );
}

/**
 * Row-level security scopes member reads; pass `organizationId` when calling with the secret key.
 */
export async function loadItmReportSources(
  db: DataClient,
  semester: ItmReportSemester,
  organizationId?: string
): Promise<ItmReportSources> {
  const { firstDay, lastDay } = semesterDays(semester);
  const { from, to } = semesterInstants(semester);

  const organizationQuery = organizationId
    ? db.from('organizations').select(organizationColumns).eq('id', organizationId).single()
    : db.from('organizations').select(organizationColumns).single();

  const [
    organization,
    members,
    clients,
    employees,
    trainings,
    testResults,
    issues,
    acknowledgements,
    steps,
    cases,
  ] = await Promise.all([
    organizationQuery,
    loadMembers(db, organizationId),
    everyRow(
      (start, end) => clientsWithFirstWork(db, lastDay, to, organizationId).range(start, end),
      'itm report: clients'
    ),
    everyRow((start, end) => {
      let query = db
        .from('employees')
        .select('id, client_id, hired_at, terminated_at, archived_at')
        // Archived rows whatever their dates: col. 5 leaves them out of the participants.
        .or(
          `archived_at.not.is.null,and(hired_at.lte.${lastDay},or(terminated_at.is.null,terminated_at.gte.${firstDay}))`
        );
      if (organizationId) query = query.eq('organization_id', organizationId);
      return query.order('id').range(start, end);
    }, 'itm report: employees'),
    everyRow((start, end) => {
      let query = db
        .from('trainings')
        .select(
          'id, client_id, held_on, duration_minutes, trainer_name, training_records(employee_id, training_signatures(signer_account_id))'
        )
        .eq('domain', 'ssm')
        .gte('held_on', firstDay)
        .lte('held_on', lastDay)
        .eq('training_records.training_signatures.slot', 'trainer')
        .is('training_records.training_signatures.voided_at', null);
      if (organizationId) query = query.eq('organization_id', organizationId);
      return query.order('id').range(start, end);
    }, 'itm report: trainings'),
    everyRow((start, end) => {
      let query = db
        .from('test_results')
        .select('id, client_id, employee_id, taken_on')
        .eq('domain', 'ssm')
        .gte('taken_on', firstDay)
        .lte('taken_on', lastDay);
      if (organizationId) query = query.eq('organization_id', organizationId);
      return query.order('id').range(start, end);
    }, 'itm report: test results'),
    everyRow((start, end) => {
      let query = db
        .from('client_documents')
        .select(
          'id, client_id, type_key, work_accident_case_id, work_accident_cases(deleting_at), document_revisions!inner(issued_at, issued_by)'
        )
        .in('type_key', countedTypeKeys)
        // Whatever the revision's status now: one issued in the semester and superseded since
        // was still issued then.
        .gte('document_revisions.issued_at', from)
        .lt('document_revisions.issued_at', to);
      if (organizationId) query = query.eq('organization_id', organizationId);
      return query.order('id').range(start, end);
    }, 'itm report: issued documents'),
    everyRow((start, end) => {
      let query = db
        .from('employee_duty_acknowledgements')
        .select('id, client_id, signed_at')
        .gte('signed_at', from)
        .lt('signed_at', to);
      if (organizationId) query = query.eq('organization_id', organizationId);
      return query.order('id').range(start, end);
    }, 'itm report: duties acknowledgements'),
    everyRow((start, end) => {
      let query = db
        .from('work_accident_steps')
        .select('id, client_id, completed_at, work_accident_cases!inner(deleting_at)')
        .is('work_accident_cases.deleting_at', null)
        .gte('completed_at', from)
        .lt('completed_at', to);
      if (organizationId) query = query.eq('organization_id', organizationId);
      return query.order('id').range(start, end);
    }, 'itm report: accident steps'),
    everyRow((start, end) => {
      let query = db
        .from('work_accident_cases')
        .select(
          'id, client_id, occurred_at, kind, ending, work_accident_victims(consequence, registering_employer_name, fiam_answers)'
        )
        .is('deleting_at', null)
        .gte('occurred_at', from)
        .lt('occurred_at', to);
      if (organizationId) query = query.eq('organization_id', organizationId);
      return query.order('id').range(start, end);
    }, 'itm report: accident cases'),
  ]);
  if (organization.error) throw fromDatabaseError(organization.error, 'itm report: organization');

  return {
    semester,
    organization: organization.data,
    members,
    clients: clients.map(toReportClient),
    employees,
    trainings: trainings.map((training) => ({
      clientId: training.client_id,
      heldOn: training.held_on,
      durationMinutes: training.duration_minutes,
      trainerName: training.trainer_name,
      trainerAccountIds: training.training_records.flatMap((record) =>
        record.training_signatures.flatMap((signature) =>
          signature.signer_account_id ? [signature.signer_account_id] : []
        )
      ),
      attendeeIds: training.training_records.map((record) => record.employee_id),
    })),
    testResults,
    issues: issues.flatMap((document) =>
      document.work_accident_cases?.deleting_at
        ? []
        : document.document_revisions.map((revision) => ({
            clientId: document.client_id,
            typeKey: document.type_key,
            issuedAt: revision.issued_at!,
            issuedBy: revision.issued_by,
            workAccidentCaseId: document.work_accident_case_id,
          }))
    ),
    dutiesAcknowledgedAt: acknowledgements,
    accidentStepsDone: steps,
    accidentCases: cases,
  };
}
