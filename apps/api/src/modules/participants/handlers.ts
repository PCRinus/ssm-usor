import type { RouteHandler } from '@hono/zod-openapi';
import {
  bulkInvitationFailureReasons,
  type BulkInvitationResult,
  bulkInvitationSkipReasons,
  type ClientParticipant,
  type EmployeeStatus,
  type ImportInvitee,
  type ParticipantChannel,
  participantErrorReasons,
  type ParticipantInvitation,
  type ParticipantKind,
  type PortalLanguage,
  typedInvitationAddress,
} from '@ssm-usor/contracts';

import { createAdminClient } from '../../lib/admin-db';
import {
  archivedClientError,
  clientIsLeadError,
  createDataClient,
  type DataClient,
  fromDatabaseError,
} from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { toIso, toIsoOrNull } from '../../lib/timestamps';
import { clientNotFound } from '../clients/lookup';
import { smsSenderOf } from '../sms-usage/sender';
import { fromParticipantError } from './errors';
import {
  deliver,
  type EmployeeName,
  invitationColumns,
  type InvitationRow,
  invite,
  loadInvitation,
  messenger,
  nameOf,
  refuseUnsendableSms,
  send,
  senderNames,
  toInvitation,
} from './invitations';
import type {
  getEmployeeParticipantRoute,
  inviteClientAdministratorRoute,
  inviteEmployeeParticipantRoute,
  inviteEmployeeParticipantsRoute,
  listClientParticipantsRoute,
  listImportPortalInviteesRoute,
  resendParticipantInvitationRoute,
  revokeClientParticipantRoute,
  revokeParticipantInvitationRoute,
} from './routes';
import { portalStandings } from './standings';

const participantColumns =
  'id, client_id, kind, employee_id, full_name, created_at, revoked_at, notice_version, language, employees!client_participants_employee_of_client(last_name, first_name), participant_invitations(channel, address, accepted_at)';

interface ParticipantRow {
  id: string;
  client_id: string;
  kind: ParticipantKind;
  employee_id: string | null;
  full_name: string | null;
  created_at: string;
  revoked_at: string | null;
  notice_version: string | null;
  language: string | null;
  employees: EmployeeName;
  participant_invitations: { channel: string; address: string; accepted_at: string | null }[];
}

function toParticipant(row: ParticipantRow): ClientParticipant {
  const invitation = row.participant_invitations.find((candidate) => candidate.accepted_at);
  return {
    id: row.id,
    clientId: row.client_id,
    kind: row.kind,
    employeeId: row.employee_id,
    fullName: nameOf(row.employees, row.full_name),
    channel: (invitation?.channel as ParticipantChannel | undefined) ?? null,
    address: invitation?.address ?? null,
    createdAt: toIso(row.created_at),
    revokedAt: toIsoOrNull(row.revoked_at),
    noticeVersion: row.notice_version,
    language: row.language as PortalLanguage | null,
  };
}

export const inviteEmployeeParticipant: RouteHandler<
  typeof inviteEmployeeParticipantRoute,
  ApiEnv
> = async (c) => {
  const { clientId, employeeId } = c.req.valid('param');
  const { channel, address } = c.req.valid('json');
  const invitation = await invite(c, {
    clientId,
    kind: 'employee',
    employeeId,
    fullName: null,
    channel,
    address,
  });
  return c.json(invitation, 201);
};

export const inviteClientAdministrator: RouteHandler<
  typeof inviteClientAdministratorRoute,
  ApiEnv
> = async (c) => {
  const { clientId } = c.req.valid('param');
  const { channel, address, employeeId, fullName } = c.req.valid('json');
  const invitation = await invite(c, {
    clientId,
    kind: 'client_administrator',
    employeeId: employeeId ?? null,
    fullName: employeeId ? null : (fullName ?? null),
    channel,
    address,
  });
  return c.json(invitation, 201);
};

export const resendParticipantInvitation: RouteHandler<
  typeof resendParticipantInvitationRoute,
  ApiEnv
> = async (c) => {
  const { invitationId } = c.req.valid('param');
  const db = createDataClient(c);
  const found = await loadInvitation(db, invitationId);
  messenger(c, found.channel as ParticipantChannel);
  if (found.channel === 'sms') {
    await refuseUnsendableSms(c, found.organization_id, found.address);
  }
  const admin = createAdminClient(c);
  const { error } = await db.rpc('resend_participant_invitation', {
    p_invitation_id: invitationId,
  });
  if (error) throw fromParticipantError(error, 'participant invitation resend');
  return c.json(await deliver(c, admin, invitationId), 200);
};

export const revokeParticipantInvitation: RouteHandler<
  typeof revokeParticipantInvitationRoute,
  ApiEnv
> = async (c) => {
  const { invitationId } = c.req.valid('param');
  const { data: revoked, error } = await createDataClient(c).rpc('revoke_participant_invitation', {
    p_invitation_id: invitationId,
  });
  if (error) throw fromParticipantError(error, 'participant invitation revoke');
  if (!revoked) throw new ApiError('not_found', 'The invitation does not exist or is closed.');
  return c.body(null, 204);
};

export const revokeClientParticipant: RouteHandler<
  typeof revokeClientParticipantRoute,
  ApiEnv
> = async (c) => {
  const { participantId } = c.req.valid('param');
  const { data: revoked, error } = await createDataClient(c).rpc('revoke_client_participant', {
    p_participant_id: participantId,
  });
  if (error) throw fromParticipantError(error, 'client participant revoke');
  if (!revoked) throw new ApiError('not_found', 'The participant does not exist or was revoked.');
  return c.body(null, 204);
};

export const getEmployeeParticipant: RouteHandler<
  typeof getEmployeeParticipantRoute,
  ApiEnv
> = async (c) => {
  const { clientId, employeeId } = c.req.valid('param');
  const db = createDataClient(c);
  const [employee, participant, invitation] = await Promise.all([
    db.from('employees').select('id').eq('id', employeeId).eq('client_id', clientId).maybeSingle(),
    db
      .from('client_participants')
      .select(participantColumns)
      .eq('client_id', clientId)
      .eq('employee_id', employeeId)
      .is('revoked_at', null)
      .maybeSingle(),
    db
      .from('participant_invitations')
      .select(invitationColumns)
      .eq('client_id', clientId)
      .eq('employee_id', employeeId)
      .is('accepted_at', null)
      .is('revoked_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (employee.error) throw fromDatabaseError(employee.error, 'participant employee');
  if (participant.error) throw fromDatabaseError(participant.error, 'employee participant');
  if (invitation.error) throw fromDatabaseError(invitation.error, 'employee invitation');
  if (!employee.data) {
    throw new ApiError('not_found', 'This employee does not exist under this client.');
  }
  return c.json(
    {
      participant: participant.data ? toParticipant(participant.data as ParticipantRow) : null,
      invitation:
        !participant.data && invitation.data
          ? toInvitation(invitation.data as InvitationRow)
          : null,
    },
    200
  );
};

export const listClientParticipants: RouteHandler<
  typeof listClientParticipantsRoute,
  ApiEnv
> = async (c) => {
  const { clientId } = c.req.valid('param');
  const db = createDataClient(c);
  const [client, participants, invitations] = await Promise.all([
    db.from('clients').select('id').eq('id', clientId).maybeSingle(),
    db
      .from('client_participants')
      .select(participantColumns)
      .eq('client_id', clientId)
      .is('revoked_at', null)
      .order('created_at')
      .limit(500),
    db
      .from('participant_invitations')
      .select(invitationColumns)
      .eq('client_id', clientId)
      .is('accepted_at', null)
      .is('revoked_at', null)
      .order('created_at', { ascending: false })
      .limit(500),
  ]);
  if (client.error) throw fromDatabaseError(client.error, 'participants client');
  if (participants.error) throw fromDatabaseError(participants.error, 'client participants');
  if (invitations.error) throw fromDatabaseError(invitations.error, 'client invitations');
  if (!client.data) throw clientNotFound();
  return c.json(
    {
      participants: (participants.data as ParticipantRow[]).map(toParticipant),
      invitations: (invitations.data as InvitationRow[]).map(toInvitation),
    },
    200
  );
};

interface InviteeRow {
  id: string;
  last_name: string;
  first_name: string;
  email: string | null;
  phone: string | null;
  status: EmployeeStatus;
  job_positions: { name: string } | null;
}

export const listImportPortalInvitees: RouteHandler<
  typeof listImportPortalInviteesRoute,
  ApiEnv
> = async (c) => {
  const { clientId, importId } = c.req.valid('param');
  const db = createDataClient(c);
  // An import records no employees of its own; the sheets it filed name each one it created or
  // completed, and stay after its proposal is dropped.
  const [found, employees, standings] = await Promise.all([
    db
      .from('imports')
      .select('id')
      .eq('id', importId)
      .eq('client_id', clientId)
      .eq('kind', 'employees')
      .eq('status', 'confirmed')
      .maybeSingle(),
    db
      .from('employees')
      .select(
        'id, last_name, first_name, email, phone, status, job_positions(name), client_files!client_files_employee_of_client!inner(import_id)'
      )
      .eq('client_id', clientId)
      .eq('client_files.import_id', importId)
      .is('archived_at', null)
      .order('last_name')
      .order('first_name')
      .limit(1000),
    portalStandings(db, clientId),
  ]);
  if (found.error) throw fromDatabaseError(found.error, 'portal invitees import');
  if (employees.error) throw fromDatabaseError(employees.error, 'portal invitees');
  if (!found.data) {
    throw new ApiError('not_found', 'No confirmed employee import of this client has this id.');
  }
  const items: ImportInvitee[] = (employees.data as unknown as InviteeRow[]).map((row) => ({
    employeeId: row.id,
    lastName: row.last_name,
    firstName: row.first_name,
    position: row.job_positions?.name ?? '',
    email: row.email,
    phone: row.phone,
    current: row.status === 'active',
    portal: standings.get(row.id) ?? null,
  }));
  return c.json({ items }, 200);
};

async function createInvitationAtAddress(
  db: DataClient,
  clientId: string,
  employeeId: string,
  address: { channel: ParticipantChannel; address: string }
) {
  const { data, error } = await db.rpc('create_employee_invitation_at_address', {
    p_client_id: clientId,
    p_employee_id: employeeId,
    p_channel: address.channel,
    p_address: address.address,
  });
  if (!error) return data.id;
  // The function saves the address before inviting at it, so either means the row refused it.
  if (
    error.code?.startsWith('23') ||
    error.message === participantErrorReasons.addressNotOfEmployee
  ) {
    console.error(`Bulk invitation contact failed: ${error.code}`);
    throw ApiError.conflict(
      bulkInvitationFailureReasons.contactNotSaved,
      'The address could not be saved to the employee.'
    );
  }
  throw fromParticipantError(error, 'bulk invitation create');
}

const savedFailures = new Set<string>([
  participantErrorReasons.accountUnavailable,
  participantErrorReasons.messageNotSent,
]);

const failureReason = (error: unknown) =>
  error instanceof ApiError
    ? (error.reason ??
      (error.code === 'not_found'
        ? bulkInvitationFailureReasons.employeeNotFound
        : bulkInvitationFailureReasons.invitationFailed))
    : bulkInvitationFailureReasons.invitationFailed;

export const inviteEmployeeParticipants: RouteHandler<
  typeof inviteEmployeeParticipantsRoute,
  ApiEnv
> = async (c) => {
  const { clientId } = c.req.valid('param');
  const { invitations } = c.req.valid('json');
  const typed = invitations.map((row) => ({
    employeeId: row.employeeId,
    address: typedInvitationAddress(row.address),
  }));
  for (const row of typed) if (row.address) messenger(c, row.address.channel);

  const db = createDataClient(c);
  const [client, employees, standings] = await Promise.all([
    db
      .from('clients')
      .select('organization_id, archived_at, stage')
      .eq('id', clientId)
      .maybeSingle(),
    db
      .from('employees')
      .select('id, status')
      .eq('client_id', clientId)
      .in(
        'id',
        typed.map((row) => row.employeeId)
      )
      .is('archived_at', null),
    portalStandings(db, clientId),
  ]);
  if (client.error) throw fromDatabaseError(client.error, 'bulk invitation client');
  if (employees.error) throw fromDatabaseError(employees.error, 'bulk invitation employees');
  if (!client.data) throw clientNotFound();
  if (client.data.archived_at) throw archivedClientError();
  if (client.data.stage === 'lead') throw clientIsLeadError();
  const names = await senderNames(db, clientId, client.data.organization_id);
  const employeeOf = new Map(employees.data.map((row) => [row.id, row]));
  const admin = createAdminClient(c);
  const sender = typed.some((row) => row.address?.channel === 'sms') ? smsSenderOf(c) : null;
  const sms = sender && {
    sender,
    subscription: await sender.subscription(client.data.organization_id),
  };

  const results: BulkInvitationResult[] = [];
  // One after the other: two rows may share an address, and the database decides between them.
  for (const { employeeId, address } of typed) {
    const result = (
      outcome: BulkInvitationResult['outcome'],
      reason: string | null,
      invitation: ParticipantInvitation | null = null
    ) => results.push({ employeeId, outcome, reason, invitation });

    const employee = employeeOf.get(employeeId);
    if (!employee) {
      result('failed', bulkInvitationFailureReasons.employeeNotFound);
      continue;
    }
    if (employee.status !== 'active') {
      result('skipped', bulkInvitationSkipReasons.formerEmployee);
      continue;
    }
    const standing = standings.get(employeeId);
    if (standing) {
      result(
        'skipped',
        standing === 'participant'
          ? bulkInvitationSkipReasons.employeeHasParticipant
          : bulkInvitationSkipReasons.employeeInvited
      );
      continue;
    }
    if (!address) {
      result('failed', participantErrorReasons.invalidAddress);
      continue;
    }
    if (sms && address.channel === 'sms') {
      const refusal = await sms.sender.gate(
        client.data.organization_id,
        address.address,
        sms.subscription
      );
      if (refusal) {
        result('failed', refusal);
        continue;
      }
    }

    let invitation: InvitationRow;
    try {
      invitation = await loadInvitation(
        db,
        await createInvitationAtAddress(db, clientId, employeeId, address)
      );
    } catch (error) {
      result('failed', failureReason(error));
      continue;
    }
    try {
      result('invited', null, await send(c, admin, invitation, names, sms ?? undefined));
    } catch (error) {
      const reason = failureReason(error);
      result('failed', reason, savedFailures.has(reason) ? toInvitation(invitation) : null);
    }
  }
  return c.json({ results }, 200);
};
