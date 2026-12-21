import type { MailService, OrganizationExportKind } from '@ssm-usor/contracts';

import type { AdminClient } from '../../lib/admin-db';
import type { AlertSender } from '../../lib/alerts';
import { type DataClient, fromDatabaseError } from '../../lib/db';
import { type ApiEnv, organizationExportsUrl } from '../../lib/env';
import { errorMessage } from '../../lib/errors';
import type { adminFileStore } from '../../lib/files';
import { romanianDay } from '../../lib/romanian';
import { deletesAtOf } from '../billing/rules';
import { accessAt, effectiveExpiresAt } from './expiry';

export type ExportFailureDeps = {
  env: ApiEnv['Bindings'];
  db: AdminClient;
  files: ReturnType<typeof adminFileStore>;
  alerts: AlertSender;
  mail: MailService | undefined;
};

export type ExportRecipient = { to: string; organizationName: string };

export async function requesterName(
  db: DataClient | AdminClient,
  userId: string | null
): Promise<string | null> {
  if (!userId) return null;
  const { data, error } = await db
    .from('profiles')
    .select('full_name')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    console.error(`Profile lookup for export requester failed: ${error.code}`);
    return null;
  }
  return data?.full_name?.trim() || null;
}

export async function requesterOwnerRecipient(
  db: AdminClient,
  organizationId: string,
  requestedBy: string | null
): Promise<ExportRecipient | null> {
  if (!requestedBy) return null;
  const [membership, organization] = await Promise.all([
    db
      .from('organization_members')
      .select('user_id')
      .eq('organization_id', organizationId)
      .eq('user_id', requestedBy)
      .eq('role', 'owner')
      .maybeSingle(),
    db.from('organizations').select('name').eq('id', organizationId).maybeSingle(),
  ]);
  if (membership.error) throw fromDatabaseError(membership.error, 'export requester membership');
  if (organization.error) {
    throw fromDatabaseError(organization.error, 'export requester organization');
  }
  if (!membership.data || !organization.data) return null;

  const user = await db.auth.admin.getUserById(requestedBy);
  if (user.error) {
    console.error(`Export requester lookup failed: ${user.error.message}`);
    return null;
  }
  const email = user.data.user?.email;
  if (!email) return null;
  return { to: email, organizationName: organization.data.name };
}

export async function sendExportReadyEmail(
  env: ApiEnv['Bindings'],
  db: AdminClient,
  archive: {
    id: string;
    organization_id: string;
    requested_by: string | null;
    kinds: string[];
    include_archived: boolean;
    expires_at: string;
    size_bytes: number;
  },
  now = new Date()
) {
  if (!env.MAIL) return false;
  try {
    const [recipient, subscription] = await Promise.all([
      requesterOwnerRecipient(db, archive.organization_id, archive.requested_by),
      db
        .from('subscriptions')
        .select('access_until')
        .eq('organization_id', archive.organization_id)
        .maybeSingle(),
    ]);
    if (subscription.error) {
      throw fromDatabaseError(subscription.error, 'export ready subscription');
    }
    if (!recipient) return false;

    const accessUntil = subscription.data?.access_until ?? null;
    const deletesAt = deletesAtOf(accessUntil, accessAt(accessUntil, now));
    const expiresAt = effectiveExpiresAt(archive.expires_at, deletesAt);

    await env.MAIL.sendOrganizationExportNotice({
      to: recipient.to,
      organizationName: recipient.organizationName,
      exportUrl: organizationExportsUrl(env),
      kind: 'ready',
      kinds: archive.kinds as OrganizationExportKind[],
      includeArchived: archive.include_archived,
      sizeBytes: archive.size_bytes,
      expiresOn: romanianDay(expiresAt),
    });
    return true;
  } catch (error) {
    console.error(`Ready email for export ${archive.id} failed: ${errorMessage(error)}`);
    return false;
  }
}

export async function sendExportFailedEmail(
  env: ApiEnv['Bindings'],
  db: AdminClient,
  archive: { id: string; organization_id: string; requested_by: string | null }
) {
  if (!env.MAIL) return false;
  try {
    const recipient = await requesterOwnerRecipient(
      db,
      archive.organization_id,
      archive.requested_by
    );
    if (!recipient) return false;

    await env.MAIL.sendOrganizationExportNotice({
      to: recipient.to,
      organizationName: recipient.organizationName,
      exportUrl: organizationExportsUrl(env),
      kind: 'failed',
    });
    return true;
  } catch (error) {
    console.error(`Failure email for export ${archive.id} failed: ${errorMessage(error)}`);
    return false;
  }
}

export async function alertExportFailed(
  alerts: AlertSender,
  details: { exportId: string; organizationId: string; reason: string; partId?: string }
) {
  if (!alerts.enabled) return false;
  return alerts.send({
    severity: 'now',
    title: 'Organization export failed',
    lines: [
      `Export: ${details.exportId}`,
      `Organization: ${details.organizationId}`,
      `Reason: ${details.reason}`,
      ...(details.partId ? [`Part: ${details.partId}`] : []),
    ],
  });
}

// Only transitions preparing -> failed while the caller's preconditions still hold, so concurrent
// failures notify and alert at most once and never overrule work that progressed meanwhile.
// Leaves `swept_at` null so the nightly sweep catches late objects uploaded by in-flight
// invocations after failure.
export async function failOrganizationExport(
  deps: ExportFailureDeps,
  exportId: string,
  reason: string,
  options: {
    partId?: string;
    pendingPartId?: string;
    expectedLeaseHolder?: string;
    maxLastProgressedAt?: string;
  } = {}
) {
  const { data: failed, error } = await deps.db.rpc('fail_organization_export', {
    p_export_id: exportId,
    ...(options.pendingPartId !== undefined ? { p_pending_part_id: options.pendingPartId } : {}),
    ...(options.expectedLeaseHolder !== undefined
      ? { p_expected_lease_holder: options.expectedLeaseHolder }
      : {}),
    ...(options.maxLastProgressedAt !== undefined
      ? { p_max_last_progressed_at: options.maxLastProgressedAt }
      : {}),
  });
  if (error) throw fromDatabaseError(error, 'fail organization export');
  if (!failed) return false;

  const { data: row, error: readError } = await deps.db
    .from('organization_exports')
    .select('id, organization_id, requested_by')
    .eq('id', exportId)
    .maybeSingle();
  if (readError) throw fromDatabaseError(readError, 'read failed organization export');

  await Promise.allSettled([
    deps.files.removeOrganizationExportFolder(`parts/${exportId}`).catch((cleanupError) => {
      console.error(
        `Parts of failed export ${exportId} were left for nightly clean-up: ${errorMessage(cleanupError)}`
      );
    }),
    deps.files.removeOrganizationExportFolder(`archives/${exportId}`).catch((cleanupError) => {
      console.error(
        `Archive folder of failed export ${exportId} was left for nightly clean-up: ${errorMessage(cleanupError)}`
      );
    }),
    ...(row
      ? [
          sendExportFailedEmail({ ...deps.env, MAIL: deps.mail }, deps.db, row),
          alertExportFailed(deps.alerts, {
            exportId: row.id,
            organizationId: row.organization_id,
            reason,
            partId: options.partId,
          }),
        ]
      : []),
  ]);

  return true;
}
