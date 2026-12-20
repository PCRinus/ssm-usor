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
import { createAdminClient } from '../../lib/admin-db';
import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError, errorMessage } from '../../lib/errors';
import { adminFileStore } from '../../lib/files';
import { deletionDateOf, effectiveExpiresAt, isExpiredAt } from './expiry';
import { archiveFileName, createPlannedExportParts } from './planning';
import { sendExportMessages } from './queue';
import type {
  createOrganizationExportRoute,
  getCurrentOrganizationExportRoute,
  getOrganizationExportDownloadRoute,
} from './routes';

const signedUrlTtlSeconds = 60;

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
  deletesAt: string | null,
  now: Date
): OrganizationExport | null {
  const base = {
    id: row.id,
    choice: {
      kinds: row.kinds as OrganizationExportKind[],
      includeArchived: row.include_archived,
    },
    requestedByName,
    requestedAt: new Date(row.requested_at).toISOString(),
  };

  if (row.state === 'preparing') return { ...base, state: 'preparing' };
  if (row.state === 'failed') return { ...base, state: 'failed' };
  if (row.state === 'expired' || !row.ready_at || row.size_bytes === null) return null;

  const expiresAt = effectiveExpiresAt(row.ready_at, row.expires_at, deletesAt);
  if (isExpiredAt(expiresAt, now)) return null;

  return {
    ...base,
    state: 'ready',
    readyAt: new Date(row.ready_at).toISOString(),
    expiresAt,
    sizeBytes: row.size_bytes,
  };
}

export const getCurrentOrganizationExport: RouteHandler<
  typeof getCurrentOrganizationExportRoute,
  ApiEnv
> = async (c) => {
  const membership = c.get('membership');
  const db = createDataClient(c);

  const [latest, subscription] = await Promise.all([
    db
      .from('organization_exports')
      .select(
        'id, kinds, include_archived, requested_by, requested_at, state, ready_at, expires_at, size_bytes'
      )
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
  if (latest.error) throw fromDatabaseError(latest.error, 'current organization export');
  if (subscription.error) {
    throw fromDatabaseError(subscription.error, 'subscription for organization export');
  }

  if (!latest.data) {
    return c.json({ archive: null } satisfies CurrentOrganizationExportResponse, 200);
  }

  const deletesAt = deletionDateOf(subscription.data?.access_until ?? null, membership.access);
  const now = new Date();
  const preliminary = presentExport(latest.data, null, deletesAt, now);
  if (!preliminary) {
    return c.json({ archive: null } satisfies CurrentOrganizationExportResponse, 200);
  }

  const name = await requesterName(db, latest.data.requested_by);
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
  const admin = createAdminClient(c);
  const db = createDataClient(c);

  const { data: active, error: activeError } = await admin
    .from('organization_exports')
    .select('id, state, storage_path')
    .eq('organization_id', membership.organizationId)
    .in('state', ['preparing', 'ready'])
    .maybeSingle();
  if (activeError) throw fromDatabaseError(activeError, 'active organization export');

  if (active?.state === 'preparing') {
    throw ApiError.conflict(
      organizationExportErrorReasons.inProgress,
      'An archive is already being prepared.'
    );
  }

  if (active?.state === 'ready') {
    const { error: expireError } = await admin
      .from('organization_exports')
      .update({ state: 'expired' })
      .eq('id', active.id)
      .eq('state', 'ready');
    if (expireError) throw fromDatabaseError(expireError, 'expire previous organization export');

    if (active.storage_path) {
      try {
        await adminFileStore(c.env, c.req.raw.signal).removeOrganizationExportObjects([
          active.storage_path,
        ]);
        await admin
          .from('organization_exports')
          .update({ file_deleted_at: new Date().toISOString() })
          .eq('id', active.id);
      } catch (deleteError) {
        console.error(
          `Replaced export ${active.id} file was left for nightly clean-up: ${errorMessage(deleteError)}`
        );
      }
    }
  }

  const { data: created, error: insertError } = await admin
    .from('organization_exports')
    .insert({
      organization_id: membership.organizationId,
      kinds,
      include_archived: includeArchived,
      requested_by: user.id,
      state: 'preparing',
    })
    .select('id, kinds, include_archived, requested_by, requested_at, state')
    .single();
  if (insertError?.code === '23505') {
    throw ApiError.conflict(
      organizationExportErrorReasons.inProgress,
      'An archive is already being prepared.'
    );
  }
  if (insertError) throw fromDatabaseError(insertError, 'create organization export');

  const parts = await createPlannedExportParts(
    admin,
    created.id,
    membership.organizationId,
    kinds,
    includeArchived
  );

  if (parts.length === 0) {
    const nowIso = new Date().toISOString();
    const { error: joinError } = await admin
      .from('organization_exports')
      .update({ join_started_at: nowIso, last_progressed_at: nowIso })
      .eq('id', created.id);
    if (joinError) throw fromDatabaseError(joinError, 'start join for empty organization export');
    await queue.send({ type: 'join', exportId: created.id });
  } else {
    await sendExportMessages(
      queue,
      parts.map((part) => ({ type: 'slice', exportId: created.id, partId: part.id }))
    );
  }

  const name = await requesterName(db, user.id);
  return c.json(
    {
      archive: {
        id: created.id,
        state: 'preparing',
        choice: {
          kinds: created.kinds as OrganizationExportKind[],
          includeArchived: created.include_archived,
        },
        requestedByName: name,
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
  const db = createDataClient(c);

  const [archive, subscription, organization] = await Promise.all([
    db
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
  if (archive.data.state !== 'ready' || !archive.data.ready_at || !archive.data.storage_path) {
    throw ApiError.conflict(
      organizationExportErrorReasons.notReady,
      'The archive is not ready to download.'
    );
  }

  const deletesAt = deletionDateOf(subscription.data?.access_until ?? null, membership.access);
  const expiresAt = effectiveExpiresAt(archive.data.ready_at, archive.data.expires_at, deletesAt);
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
