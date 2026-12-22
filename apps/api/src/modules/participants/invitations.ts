import {
  type ParticipantChannel,
  participantErrorReasons,
  type ParticipantInvitation,
  type ParticipantInvitationStatus,
  type ParticipantKind,
  type SmsRefusalReason,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import { type AdminClient, createAdminClient } from '../../lib/admin-db';
import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import { type ApiEnv, portalOrigin } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { toIso } from '../../lib/timestamps';
import type { EntitlementRow } from '../billing/entitlements';
import { smsRefusalError, type SmsSender, smsSenderOf } from '../sms-usage/sender';
import { ensureParticipantAccount } from './account';
import { fromParticipantError } from './errors';

// The database refuses a resend inside this window (PRT05); the response says when it opens.
const RESEND_AFTER_MS = 10 * 60 * 1000;

export const invitationColumns =
  'id, organization_id, client_id, kind, employee_id, full_name, channel, address, last_sent_at, expires_at, accepted_at, revoked_at, created_at, employees!participant_invitations_employee_of_client(last_name, first_name)';

export type EmployeeName = { last_name: string; first_name: string } | null;

export interface InvitationRow {
  id: string;
  organization_id: string;
  client_id: string;
  kind: ParticipantKind;
  employee_id: string | null;
  full_name: string | null;
  channel: string;
  address: string;
  last_sent_at: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
  employees: EmployeeName;
}

export const nameOf = (employee: EmployeeName, fullName: string | null) =>
  employee ? `${employee.last_name} ${employee.first_name}` : (fullName ?? '');

function statusOf(row: InvitationRow): ParticipantInvitationStatus {
  if (row.accepted_at) return 'accepted';
  if (row.revoked_at) return 'revoked';
  return Date.parse(row.expires_at) <= Date.now() ? 'expired' : 'open';
}

export function toInvitation(row: InvitationRow): ParticipantInvitation {
  return {
    id: row.id,
    clientId: row.client_id,
    kind: row.kind,
    employeeId: row.employee_id,
    fullName: nameOf(row.employees, row.full_name),
    channel: row.channel as ParticipantChannel,
    address: row.address,
    status: statusOf(row),
    lastSentAt: toIso(row.last_sent_at),
    resendableAt: new Date(Date.parse(row.last_sent_at) + RESEND_AFTER_MS).toISOString(),
    expiresAt: toIso(row.expires_at),
    createdAt: toIso(row.created_at),
  };
}

// The generated types take no null for these arguments, though the function reads null as
// "none"; leaving them out would make PostgREST look for a function without them.
export const none = null as unknown as string;

export function messenger(c: Context<ApiEnv>, channel: ParticipantChannel) {
  const service = channel === 'email' ? c.env.MAIL : c.env.SMS;
  if (!service) throw new ApiError('service_unavailable');
  return service;
}

export async function loadInvitation(db: DataClient, invitationId: string) {
  const { data, error } = await db
    .from('participant_invitations')
    .select(invitationColumns)
    .eq('id', invitationId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'participant invitation');
  if (!data) throw new ApiError('not_found', 'The invitation does not exist.');
  return data as InvitationRow;
}

export interface SenderNames {
  clientName: string;
  organizationName: string;
}

export async function senderNames(
  db: DataClient,
  clientId: string,
  organizationId: string
): Promise<SenderNames> {
  const [client, organization] = await Promise.all([
    db.from('clients').select('legal_name').eq('id', clientId).single(),
    db.from('organizations').select('name').eq('id', organizationId).single(),
  ]);
  if (client.error) throw fromDatabaseError(client.error, 'participant invitation client');
  if (organization.error) {
    throw fromDatabaseError(organization.error, 'participant invitation organization');
  }
  return { clientName: client.data.legal_name, organizationName: organization.data.name };
}

// Runs after the database has saved the invitation and its send time, so a failure here
// leaves the row for a resend once the 10 minutes are over.
export async function deliver(c: Context<ApiEnv>, admin: AdminClient, invitationId: string) {
  const db = createDataClient(c);
  const invitation = await loadInvitation(db, invitationId);
  const names = await senderNames(db, invitation.client_id, invitation.organization_id);
  return send(c, admin, invitation, names);
}

export async function send(
  c: Context<ApiEnv>,
  admin: AdminClient,
  invitation: InvitationRow,
  names: SenderNames,
  sms?: { sender: SmsSender; subscription: EntitlementRow | null }
) {
  const channel = invitation.channel as ParticipantChannel;
  await ensureParticipantAccount(admin, channel, invitation.address);

  const message = {
    to: invitation.address,
    ...names,
    portalUrl: portalOrigin(c.env),
  };
  let refusal: SmsRefusalReason | null = null;
  try {
    if (channel === 'email') {
      await messenger(c, 'email').sendParticipantInvitation(message);
    } else {
      messenger(c, 'sms');
      const outcome = await (sms?.sender ?? smsSenderOf(c)).send(
        {
          organizationId: invitation.organization_id,
          kind: 'participant_invitation',
          to: invitation.address,
          deliver: (service) => service.sendParticipantInvitation(message),
        },
        sms?.subscription
      );
      if (!outcome.sent) refusal = outcome.reason;
    }
  } catch (error) {
    console.error(
      `Participant invitation ${channel} failed: ${error instanceof Error ? error.name : 'unknown'}`
    );
    throw new ApiError(
      'service_unavailable',
      'The invitation is saved, but its message could not be sent; resend it in 10 minutes.',
      undefined,
      participantErrorReasons.messageNotSent
    );
  }
  if (refusal) throw smsRefusalError(refusal);

  return toInvitation(invitation);
}

// Before anything is saved: an SMS invitation that cannot go out is refused, not kept for a resend.
export async function refuseUnsendableSms(
  c: Context<ApiEnv>,
  organizationId: string,
  phone: string
) {
  const refusal = await smsSenderOf(c).gate(organizationId, phone);
  if (refusal) throw smsRefusalError(refusal);
}

export async function invite(
  c: Context<ApiEnv>,
  args: {
    clientId: string;
    kind: ParticipantKind;
    employeeId: string | null;
    fullName: string | null;
    channel: ParticipantChannel;
    address: string;
  }
) {
  messenger(c, args.channel);
  if (args.channel === 'sms') {
    await refuseUnsendableSms(c, c.get('membership').organizationId, args.address);
  }
  const admin = createAdminClient(c);
  return deliver(c, admin, await createInvitation(createDataClient(c), args));
}

export const inviteEmployee = (
  c: Context<ApiEnv>,
  clientId: string,
  employeeId: string,
  contact: { channel: ParticipantChannel; address: string }
) => invite(c, { clientId, kind: 'employee', employeeId, fullName: null, ...contact });

export async function createInvitation(
  db: DataClient,
  args: {
    clientId: string;
    kind: ParticipantKind;
    employeeId: string | null;
    fullName: string | null;
    channel: ParticipantChannel;
    address: string;
  }
) {
  const { data, error } = await db.rpc('create_participant_invitation', {
    p_client_id: args.clientId,
    p_kind: args.kind,
    p_employee_id: args.employeeId ?? none,
    p_full_name: args.fullName ?? none,
    p_channel: args.channel,
    p_address: args.address,
  });
  if (error) throw fromParticipantError(error, 'participant invitation create');
  return data.id;
}
