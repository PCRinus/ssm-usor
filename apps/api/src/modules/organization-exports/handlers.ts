import type { RouteHandler } from '@hono/zod-openapi';
import {
  type CurrentOrganizationExportResponse,
  type OrganizationExport,
  type OrganizationExportDownload,
  organizationExportErrorReasons,
  type OrganizationExportKind,
  type OrganizationExportResponse,
} from '@ssm-usor/contracts';

import type { Database } from '../../database.types';
import { createAdminClient, createLastingAdminClient } from '../../lib/admin-db';
import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError, errorMessage } from '../../lib/errors';
import { adminFileStore } from '../../lib/files';
import { deletionDateOf, effectiveExpiresAt, isExpiredAt } from './expiry';
import { archiveFileName, planExportPartsForOrganization } from './planning';
import { sendExportMessages } from './queue';
import type {
  createOrganizationExportRoute,
  getCurrentOrganizationExportRoute,
  getOrganizationExportDownloadRoute,
} from './routes';

const signedUrlTtlSeconds = 60;
const summaryColumns =
  'id, kinds, include_archived, requested_by, requested_at, state, ready_at, expires_at, size_bytes';

type ExportSummaryRow = Pick<
  Database['public']['Tables']['organization_exports']['Row'],
  | 'id'
  | 'kinds'
  | 'include_archived'
  | 'requested_by'
  | 'requested_at'
  | 'state'
  | 'ready_at'
  | 'expires_at'
  | 'size_bytes'
>;

async function requesterName(db: DataClient, userId: string | null) {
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

function presentExport(
  row: ExportSummaryRow,
  requestedByName: string | null,
  callerUserId: string,
  deletesAt: string | null,
  now: Date,
  replacementFailed = false
): OrganizationExport | null {
  const base = {
    id: row.id,
    choice: {
      kinds: row.kinds as OrganizationExportKind[],
      includeArchived: row.include_archived,
    },
    requestedByName,
    requestedByMe: row.requested_by !== null && row.requested_by === callerUserId,
    requestedAt: new Date(row.requested_at).toISOString(),
  };

  if (row.state === 'preparing') return { ...base, state: 'preparing' };
  if (row.state === 'failed') return { ...base, state: 'failed' };
  if (row.state === 'expired' || !row.ready_at || !row.expires_at || row.size_bytes === null) {
    return null;
  }

  const expiresAt = effectiveExpiresAt(row.expires_at, deletesAt);
  if (isExpiredAt(expiresAt, now)) return null;

  return {
    ...base,
    state: 'ready',
    readyAt: new Date(row.ready_at).toISOString(),
    expiresAt,
    sizeBytes: row.size_bytes,
    replacementFailed,
  };
}

export const getCurrentOrganizationExport: RouteHandler<
  typeof getCurrentOrganizationExportRoute,
  ApiEnv
> = async (c) => {
  const membership = c.get('membership');
  const callerUserId = c.get('user').id;
  const db = createDataClient(c);

  const [active, latest, subscription] = await Promise.all([
    db
      .from('organization_exports')
      .select(summaryColumns)
      .eq('organization_id', membership.organizationId)
      .in('state', ['preparing', 'ready']),
    db
      .from('organization_exports')
      .select(summaryColumns)
      .eq('organization_id', membership.organizationId)
      .order('requested_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from('subscriptions')
      .select('access_until')
      .eq('organization_id', membership.organizationId)
      .maybeSingle(),
  ]);
  if (active.error) throw fromDatabaseError(active.error, 'active organization exports');
  if (latest.error) throw fromDatabaseError(latest.error, 'current organization export');
  if (subscription.error) {
    throw fromDatabaseError(subscription.error, 'subscription for organization export');
  }

  const deletesAt = deletionDateOf(subscription.data?.access_until ?? null, membership.access);
  const now = new Date();
  const preparing = active.data.find((row) => row.state === 'preparing');
  const ready = active.data.find((row) => row.state === 'ready');

  let selected: ExportSummaryRow | null = null;
  let preliminary: OrganizationExport | null = null;

  if (preparing) {
    selected = preparing;
    preliminary = presentExport(preparing, null, callerUserId, deletesAt, now);
  } else if (latest.data) {
    if (latest.data.state === 'failed' && ready) {
      const liveReady = presentExport(ready, null, callerUserId, deletesAt, now, true);
      if (liveReady) {
        selected = ready;
        preliminary = liveReady;
      }
    }
    if (!preliminary) {
      selected = latest.data;
      preliminary = presentExport(latest.data, null, callerUserId, deletesAt, now, false);
    }
  }

  if (!selected || !preliminary) {
    return c.json({ archive: null } satisfies CurrentOrganizationExportResponse, 200);
  }

  const name = await requesterName(db, selected.requested_by);
  return c.json(
    {
      archive: { ...preliminary, requestedByName: name },
    } satisfies CurrentOrganizationExportResponse,
    200
  );
};

export const createOrganizationExport: RouteHandler<
  typeof createOrganizationExportRoute,
  ApiEnv
> = async (c) => {
  const queue = c.env.EXPORT_QUEUE;
  if (!queue) throw new ApiError('service_unavailable', 'Organization exports are not configured.');

  const { kinds, includeArchived } = c.req.valid('json');
  const membership = c.get('membership');
  const user = c.get('user');
  const admin = createLastingAdminClient(c);
  const db = createDataClient(c);

  const planned = await planExportPartsForOrganization(
    admin,
    membership.organizationId,
    kinds,
    includeArchived
  );

  const { data: createdRows, error: createError } = await admin.rpc('create_organization_export', {
    p_organization_id: membership.organizationId,
    p_kinds: kinds,
    p_include_archived: includeArchived,
    p_requested_by: user.id,
    p_parts: planned,
  });
  if (createError?.code === '23505') {
    throw ApiError.conflict(
      organizationExportErrorReasons.inProgress,
      'An archive is already being prepared.'
    );
  }
  if (createError) throw fromDatabaseError(createError, 'create organization export');
  const created = createdRows[0];
  if (!created) throw new ApiError('internal_error', 'The archive request was not created.');

  try {
    if (created.part_ids.length === 0) {
      await queue.send({ type: 'join', exportId: created.export_id });
    } else {
      await sendExportMessages(
        queue,
        created.part_ids.map((partId) => ({ type: 'slice', exportId: created.export_id, partId }))
      );
    }
  } catch (queueError) {
    // The export and its parts are committed; the hourly watchdog re-sends untaken work.
    console.error(
      `Export ${created.export_id} messages were not sent immediately: ${errorMessage(queueError)}`
    );
  }

  const name = await requesterName(db, user.id);
  return c.json(
    {
      archive: {
        id: created.export_id,
        state: 'preparing',
        choice: { kinds, includeArchived },
        requestedByName: name,
        requestedByMe: true,
        requestedAt: new Date(created.requested_at).toISOString(),
      },
    } satisfies OrganizationExportResponse,
    202
  );
};

export const getOrganizationExportDownload: RouteHandler<
  typeof getOrganizationExportDownloadRoute,
  ApiEnv
> = async (c) => {
  const { exportId } = c.req.valid('param');
  const membership = c.get('membership');
  const admin = createAdminClient(c);
  const db = createDataClient(c);

  const [archive, subscription, organization] = await Promise.all([
    // `storage_path` is withheld from `authenticated` column grants; read with the secret key
    // scoped to the verified owner's organization.
    admin
      .from('organization_exports')
      .select('id, state, ready_at, expires_at, storage_path')
      .eq('id', exportId)
      .eq('organization_id', membership.organizationId)
      .maybeSingle(),
    db
      .from('subscriptions')
      .select('access_until')
      .eq('organization_id', membership.organizationId)
      .maybeSingle(),
    db.from('organizations').select('name').eq('id', membership.organizationId).single(),
  ]);
  if (archive.error) throw fromDatabaseError(archive.error, 'organization export for download');
  if (subscription.error) {
    throw fromDatabaseError(subscription.error, 'subscription for export download');
  }
  if (organization.error) {
    throw fromDatabaseError(organization.error, 'organization for export download');
  }

  if (!archive.data) throw new ApiError('not_found', 'No such archive.');
  if (archive.data.state === 'expired') {
    throw ApiError.conflict(organizationExportErrorReasons.expired, 'The archive has expired.');
  }
  if (
    archive.data.state !== 'ready' ||
    !archive.data.ready_at ||
    !archive.data.expires_at ||
    !archive.data.storage_path
  ) {
    throw ApiError.conflict(
      organizationExportErrorReasons.notReady,
      'The archive is not ready to download.'
    );
  }

  const deletesAt = deletionDateOf(subscription.data?.access_until ?? null, membership.access);
  const expiresAt = effectiveExpiresAt(archive.data.expires_at, deletesAt);
  if (isExpiredAt(expiresAt, new Date())) {
    throw ApiError.conflict(organizationExportErrorReasons.expired, 'The archive has expired.');
  }

  const fileName = archiveFileName(organization.data.name, archive.data.ready_at);
  const url = await adminFileStore(c.env, c.req.raw.signal).organizationExportDownloadLink(
    archive.data.storage_path,
    fileName,
    signedUrlTtlSeconds
  );

  return c.json({ url, fileName } satisfies OrganizationExportDownload, 200);
};
