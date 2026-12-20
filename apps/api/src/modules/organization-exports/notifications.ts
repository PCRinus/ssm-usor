import type { MailService, OrganizationExportKind } from '@ssm-usor/contracts';

import type { AdminClient } from '../../lib/admin-db';
import type { AlertSender } from '../../lib/alerts';
import { fromDatabaseError } from '../../lib/db';
import { type ApiEnv, organizationExportsUrl } from '../../lib/env';
import { errorMessage } from '../../lib/errors';
import type { adminFileStore } from '../../lib/files';
import { romanianDay } from '../../lib/romanian';
import { accessAt, deletionDateOf, effectiveExpiresAt } from './expiry';

export type ExportFailureDeps = {
  env: ApiEnv['Bindings'];
  db: AdminClient;
  files: ReturnType<typeof adminFileStore>;
  alerts: AlertSender;
  mail: MailService | undefined;
};

export type ExportRecipient = { to: string; organizationName: string };

/**
 * The person who requested the archive, only while they are still an owner of the organization
 * (ADR 029).
 */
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
    ready_at: string;
    expires_at: string | null;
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
    const deletesAt = deletionDateOf(accessUntil, accessAt(accessUntil, now));
    const expiresAt = effectiveExpiresAt(archive.ready_at, archive.expires_at, deletesAt);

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

// Only transitions preparing -> failed, so concurrent failures notify and alert at most once.
export async function failOrganizationExport(
  deps: ExportFailureDeps,
  exportId: string,
  reason: string,
  options: { partId?: string; now?: Date } = {}
) {
  const { data, error } = await deps.db
    .from('organization_exports')
    .update({ state: 'failed' })
    .eq('id', exportId)
    .eq('state', 'preparing')
    .select('id, organization_id, requested_by')
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'fail organization export');
  if (!data) return false;

  const now = options.now ?? new Date();
  await Promise.allSettled([
    (async () => {
      try {
        await deps.files.removeOrganizationExportFolder(`parts/${exportId}`);
        const marked = await deps.db
          .from('organization_exports')
          .update({ parts_cleaned_at: now.toISOString() })
          .eq('id', exportId);
        if (marked.error) {
          console.error(
            `Failed export ${exportId} parts_cleaned_at was not saved: ${marked.error.message}`
          );
        }
      } catch (cleanupError) {
        console.error(
          `Parts of failed export ${exportId} were left for nightly clean-up: ${errorMessage(cleanupError)}`
        );
      }
    })(),
    sendExportFailedEmail({ ...deps.env, MAIL: deps.mail }, deps.db, data),
    alertExportFailed(deps.alerts, {
      exportId: data.id,
      organizationId: data.organization_id,
      reason,
      partId: options.partId,
    }),
  ]);

  return true;
}
