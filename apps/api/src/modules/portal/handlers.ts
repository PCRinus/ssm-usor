import type { RouteHandler } from '@hono/zod-openapi';
import {
  type PortalClientEmployee,
  type PortalEmployeeData,
  type PortalMe,
  type PortalResponsiblePerson,
  type PortalTrainingRecord,
  type PortalTrainingRecordsResponse,
  type TrainingDomain,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import { readAnalyticsChoices, saveAnalyticsChoice } from '../../lib/analytics-choices';
import { contentDisposition } from '../../lib/content-disposition';
import { createDataClient, type DataClient, everyRow, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { createAdminFileStore } from '../../lib/files';
import {
  createPortalReadClient,
  employeeOfParticipation,
  participantEmployee,
  type Participation,
  participationOf,
} from '../../lib/participant';
import { particularsColumns, toParticulars } from '../employees/particulars';
import {
  recordSlots,
  requestColumns,
  type RequestRow,
  signatureColumns,
  type SignatureRow,
} from '../signing/record-slots';
import { testStatusColumns, toEmployeeTests } from '../tests/status';
import {
  drawTrainingSheet,
  missingSheetDataResponse,
  storedSheetLink,
  trainingSheetReadiness,
} from '../trainings/employee-sheets';
import { toEmployeeTraining, trainingStatusColumns } from '../trainings/status';
import { toAdmission } from '../trainings/training-rows';
import type {
  getPortalEmployeeDataRoute,
  getPortalEmployeeTrainingSheetLinkRoute,
  getPortalEmployeeTrainingSheetRoute,
  getPortalEmployeeTrainingSheetsRoute,
  getPortalMeRoute,
  getPortalTrainingSheetLinkRoute,
  getPortalTrainingSheetRoute,
  getPortalTrainingSheetsRoute,
  listPortalClientEmployeesRoute,
  listPortalEmployeeTrainingRecordsRoute,
  listPortalResponsiblePersonsRoute,
  listPortalTrainingRecordsRoute,
  recordPortalNoticeRoute,
  setPortalAnalyticsChoiceRoute,
  setPortalLanguageRoute,
} from './routes';

// Read with the secret key: every select names its columns, so the CNP, the specialist's notes and
// the provider's bank and terms never leave.
const recordColumns = `id, occupation, admitted_on, admitted_by_name, admitted_by_job_title, trainings!inner(domain, phase, held_on, duration_minutes, material, trainer_name, trainer_job_title, verifier_name, verifier_job_title, supplementary_reason, source, created_at), signature_requests!signature_requests_record_of_client(${requestColumns}), training_signatures!training_signatures_record_of_client(${signatureColumns})`;

const dataColumns =
  `last_name, first_name, employee_number, job_title, hired_at, residence_address, ${particularsColumns}, job_positions(name), client_workplaces!employees_workplace_in_client(name), ${trainingStatusColumns}` as const;

const employeeListColumns =
  `id, last_name, first_name, job_positions(name), client_workplaces!employees_workplace_in_client(name), ${trainingStatusColumns}, ${testStatusColumns}` as const;

const responsiblePersonColumns =
  'id, full_name, job_title, roles, employee_id, client_workplaces!client_responsible_persons_workplace_of_client(name)';

type EmployeeRef = { clientId: string; employeeId: string; organizationId?: string };

// The reads take the secret key, so this is the only check between an employee participant and
// the rest of the client's employees.
function administrator(c: Context<ApiEnv>, participantId: string) {
  const participation = participationOf(c, participantId);
  if (participation.kind !== 'client_administrator') {
    throw new ApiError(
      'forbidden',
      "Only the client administrator sees the client's employees and responsible persons."
    );
  }
  return participation;
}

const administeredEmployee = (
  c: Context<ApiEnv>,
  participantId: string,
  employeeId: string
): EmployeeRef => ({ clientId: administrator(c, participantId).clientId, employeeId });

const noSuchEmployee = () =>
  new ApiError('not_found', 'This employee does not exist under this client.');

export async function trainingRecords(
  db: DataClient,
  { clientId, employeeId, organizationId }: EmployeeRef
): Promise<PortalTrainingRecordsResponse> {
  let employeeQuery = db
    .from('employees')
    .select(`id, ${trainingStatusColumns}`)
    .eq('id', employeeId)
    .eq('client_id', clientId);
  let recordsQuery = db
    .from('training_records')
    .select(recordColumns)
    .eq('employee_id', employeeId)
    .eq('client_id', clientId);
  if (organizationId) {
    employeeQuery = employeeQuery.eq('organization_id', organizationId);
    recordsQuery = recordsQuery.eq('organization_id', organizationId);
  }
  const [employee, records] = await Promise.all([
    employeeQuery.maybeSingle(),
    recordsQuery
      .order('trainings(held_on)', { ascending: false })
      .order('trainings(created_at)', { ascending: false })
      .order('id')
      .order('created_at', { referencedTable: 'signature_requests', ascending: false })
      .order('created_at', { referencedTable: 'training_signatures', ascending: false }),
  ]);
  if (employee.error) throw fromDatabaseError(employee.error, 'portal records employee');
  if (records.error) throw fromDatabaseError(records.error, 'portal training records');
  if (!employee.data) throw noSuchEmployee();
  return {
    items: records.data.map((record): PortalTrainingRecord => ({
      id: record.id,
      domain: record.trainings.domain,
      phase: record.trainings.phase,
      heldOn: record.trainings.held_on,
      durationMinutes: record.trainings.duration_minutes,
      material: record.trainings.material,
      trainer: {
        name: record.trainings.trainer_name,
        jobTitle: record.trainings.trainer_job_title,
      },
      verifier:
        record.trainings.verifier_name !== null && record.trainings.verifier_job_title !== null
          ? { name: record.trainings.verifier_name, jobTitle: record.trainings.verifier_job_title }
          : null,
      supplementaryReason: record.trainings.supplementary_reason,
      source: record.trainings.source,
      occupation: record.occupation,
      admission: toAdmission(record),
      slots: recordSlots(
        { verifierName: record.trainings.verifier_name, admittedOn: record.admitted_on },
        record.signature_requests as RequestRow[],
        record.training_signatures as SignatureRow[],
        []
      ).map(({ slot, state, signedAt, signerName, signerJobTitle }) => ({
        slot,
        state,
        signedAt,
        signerName,
        signerJobTitle,
      })),
    })),
    training: toEmployeeTraining(employee.data.training_status),
  };
}

// A missing employee row answers 404 inside loadSheetFacts, which the readiness reads.
const sheets = (c: Context<ApiEnv>, { clientId, employeeId }: EmployeeRef) =>
  trainingSheetReadiness(createPortalReadClient(c), clientId, employeeId);

const sheet = (
  c: Context<ApiEnv>,
  employee: EmployeeRef,
  domain: TrainingDomain,
  sequence: number | undefined
) =>
  drawTrainingSheet(
    c,
    createPortalReadClient(c),
    { ...employee, domain, sequence },
    createAdminFileStore(c).readTemplate
  );

export const getPortalMe: RouteHandler<typeof getPortalMeRoute, ApiEnv> = async (c) =>
  c.json(
    {
      participations: c.get('participations').map((participation) => ({
        participantId: participation.participantId,
        organizationName: participation.organizationName,
        clientId: participation.clientId,
        clientName: participation.clientName,
        kind: participation.kind,
        employeeId: participation.employeeId,
        fullName: participation.fullName,
        noticeVersion: participation.noticeVersion,
        language: participation.language,
      })),
      analyticsChoices: await readAnalyticsChoices(createDataClient(c), 'portal'),
    } satisfies PortalMe,
    200
  );

export const setPortalAnalyticsChoice: RouteHandler<
  typeof setPortalAnalyticsChoiceRoute,
  ApiEnv
> = async (c) =>
  c.json(
    await saveAnalyticsChoice(
      createDataClient(c),
      'portal',
      c.req.valid('param').purpose,
      c.req.valid('json')
    ),
    200
  );

export const recordPortalNotice: RouteHandler<typeof recordPortalNoticeRoute, ApiEnv> = async (
  c
) => {
  const { participantId } = c.req.valid('param');
  const { version } = c.req.valid('json');
  participationOf(c, participantId);
  const { data: recorded, error } = await createDataClient(c).rpc('record_participant_notice', {
    p_participant_id: participantId,
    p_version: version,
  });
  if (error) throw fromDatabaseError(error, 'record participant notice');
  if (!recorded) throw new ApiError('not_found', 'This participation is not yours.');
  return c.body(null, 204);
};

export const setPortalLanguage: RouteHandler<typeof setPortalLanguageRoute, ApiEnv> = async (c) => {
  const { participantId } = c.req.valid('param');
  const { language } = c.req.valid('json');
  participationOf(c, participantId);
  const { data: saved, error } = await createDataClient(c).rpc('set_participant_language', {
    p_participant_id: participantId,
    p_language: language,
  });
  if (error) throw fromDatabaseError(error, 'set participant language');
  if (!saved) throw new ApiError('not_found', 'This participation is not yours.');
  return c.body(null, 204);
};

export const listPortalTrainingRecords: RouteHandler<
  typeof listPortalTrainingRecordsRoute,
  ApiEnv
> = async (c) => {
  const { participantId } = c.req.valid('param');
  const employee = participantEmployee(c, participantId);
  return c.json(await trainingRecords(createPortalReadClient(c), employee), 200);
};

export async function portalEmployeeData(
  db: DataClient,
  participation: Participation
): Promise<PortalEmployeeData> {
  const { clientId, employeeId } = employeeOfParticipation(participation);
  const [employee, organization] = await Promise.all([
    db
      .from('employees')
      .select(dataColumns)
      .eq('id', employeeId)
      .eq('client_id', clientId)
      .eq('organization_id', participation.organizationId)
      .maybeSingle(),
    db.from('organizations').select('name, phone').eq('id', participation.organizationId).single(),
  ]);
  if (employee.error) throw fromDatabaseError(employee.error, 'portal employee data');
  if (organization.error) throw fromDatabaseError(organization.error, 'portal provider');
  if (!employee.data) throw noSuchEmployee();
  const row = employee.data;
  return {
    employee: {
      lastName: row.last_name,
      firstName: row.first_name,
      employeeNumber: row.employee_number,
      contractTitle: row.job_title,
      position: row.job_positions.name,
      workplace: row.client_workplaces?.name ?? null,
      hiredAt: row.hired_at,
      residenceAddress: row.residence_address,
      ...toParticulars(row),
    },
    training: toEmployeeTraining(row.training_status),
    client: { name: participation.clientName },
    provider: { name: organization.data.name, phone: organization.data.phone },
  };
}

export const getPortalEmployeeData: RouteHandler<
  typeof getPortalEmployeeDataRoute,
  ApiEnv
> = async (c) => {
  const { participantId } = c.req.valid('param');
  const participation = participationOf(c, participantId);
  return c.json(await portalEmployeeData(createPortalReadClient(c), participation), 200);
};

export const getPortalTrainingSheets: RouteHandler<
  typeof getPortalTrainingSheetsRoute,
  ApiEnv
> = async (c) => {
  const { participantId } = c.req.valid('param');
  return c.json(await sheets(c, participantEmployee(c, participantId)), 200);
};

export const getPortalTrainingSheet: RouteHandler<
  typeof getPortalTrainingSheetRoute,
  ApiEnv
> = async (c) => {
  const { participantId, domain } = c.req.valid('param');
  const { sequence } = c.req.valid('query');
  const drawn = await sheet(c, participantEmployee(c, participantId), domain, sequence);
  if ('missing' in drawn) return c.json(missingSheetDataResponse(drawn.missing), 409);
  return c.body(new Uint8Array(drawn.pdf), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': contentDisposition('attachment', drawn.fileName),
  });
};

export const listPortalClientEmployees: RouteHandler<
  typeof listPortalClientEmployeesRoute,
  ApiEnv
> = async (c) => {
  const { participantId } = c.req.valid('param');
  const { clientId } = administrator(c, participantId);
  const db = createPortalReadClient(c);
  const rows = await everyRow(
    (from, to) =>
      db
        .from('employees')
        .select(employeeListColumns)
        .eq('client_id', clientId)
        .neq('status', 'terminated')
        .is('archived_at', null)
        .order('last_name')
        .order('first_name')
        .order('id')
        .range(from, to),
    'portal client employees'
  );
  return c.json(
    {
      items: rows.map((row): PortalClientEmployee => ({
        id: row.id,
        lastName: row.last_name,
        firstName: row.first_name,
        position: row.job_positions.name,
        workplace: row.client_workplaces?.name ?? null,
        training: toEmployeeTraining(row.training_status),
        tests: toEmployeeTests(row.test_status),
      })),
    },
    200
  );
};

export const listPortalResponsiblePersons: RouteHandler<
  typeof listPortalResponsiblePersonsRoute,
  ApiEnv
> = async (c) => {
  const { participantId } = c.req.valid('param');
  const { clientId } = administrator(c, participantId);
  const { data, error } = await createPortalReadClient(c)
    .from('client_responsible_persons')
    .select(responsiblePersonColumns)
    .eq('client_id', clientId)
    .is('archived_at', null)
    .order('full_name')
    .order('id');
  if (error) throw fromDatabaseError(error, 'portal responsible persons');
  return c.json(
    {
      items: data.map((row): PortalResponsiblePerson => ({
        id: row.id,
        fullName: row.full_name,
        jobTitle: row.job_title,
        roles: row.roles,
        employeeId: row.employee_id,
        workplace: row.client_workplaces?.name ?? null,
      })),
    },
    200
  );
};

export const listPortalEmployeeTrainingRecords: RouteHandler<
  typeof listPortalEmployeeTrainingRecordsRoute,
  ApiEnv
> = async (c) => {
  const { participantId, employeeId } = c.req.valid('param');
  const employee = administeredEmployee(c, participantId, employeeId);
  return c.json(await trainingRecords(createPortalReadClient(c), employee), 200);
};

export const getPortalTrainingSheetLink: RouteHandler<
  typeof getPortalTrainingSheetLinkRoute,
  ApiEnv
> = async (c) => {
  const { participantId, domain } = c.req.valid('param');
  const { sequence } = c.req.valid('query');
  const employee = participantEmployee(c, participantId);
  return c.json(
    await storedSheetLink(c, createPortalReadClient(c), { ...employee, domain, sequence }),
    200
  );
};

export const getPortalEmployeeTrainingSheets: RouteHandler<
  typeof getPortalEmployeeTrainingSheetsRoute,
  ApiEnv
> = async (c) => {
  const { participantId, employeeId } = c.req.valid('param');
  return c.json(await sheets(c, administeredEmployee(c, participantId, employeeId)), 200);
};

export const getPortalEmployeeTrainingSheet: RouteHandler<
  typeof getPortalEmployeeTrainingSheetRoute,
  ApiEnv
> = async (c) => {
  const { participantId, employeeId, domain } = c.req.valid('param');
  const { sequence } = c.req.valid('query');
  const drawn = await sheet(
    c,
    administeredEmployee(c, participantId, employeeId),
    domain,
    sequence
  );
  if ('missing' in drawn) return c.json(missingSheetDataResponse(drawn.missing), 409);
  return c.body(new Uint8Array(drawn.pdf), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': contentDisposition('attachment', drawn.fileName),
  });
};

export const getPortalEmployeeTrainingSheetLink: RouteHandler<
  typeof getPortalEmployeeTrainingSheetLinkRoute,
  ApiEnv
> = async (c) => {
  const { participantId, employeeId, domain } = c.req.valid('param');
  const { sequence } = c.req.valid('query');
  const employee = administeredEmployee(c, participantId, employeeId);
  return c.json(
    await storedSheetLink(c, createPortalReadClient(c), { ...employee, domain, sequence }),
    200
  );
};
