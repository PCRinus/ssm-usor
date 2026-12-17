import type { RouteHandler } from '@hono/zod-openapi';
import {
  clientFileErrorReasons,
  romanianCalendarDay,
  uploadWorkAccidentEvidenceQuerySchema,
  workAccidentMinorReportFileTypes,
  workAccidentStatementsBucket,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';
import type { z } from 'zod';

import { createLastingAdminClient } from '../../lib/admin-db';
import { createDataClient, type DataClient, everyRow } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError, failureLabel } from '../../lib/errors';
import { backupProducer } from '../../lib/file-backups';
import { adminFileStore, createAdminFileStore, createFileStore } from '../../lib/files';
import { sha256 } from '../../lib/hash';
import { checkedClientFileType } from '../client-files/file-type';
import { requireWritableClient } from '../clients/lookup';
import { type EvidenceRow, findWorkAccident, toEvidence, workAccidentNotFound } from './cases';
import {
  evidenceLocked,
  evidenceUnavailable,
  invalidStep,
  workAccidentClosed,
  workAccidentDatabaseError,
} from './errors';
import type {
  deleteWorkAccidentEvidenceRoute,
  deleteWorkAccidentRoute,
  downloadWorkAccidentEvidenceRoute,
  replaceWorkAccidentEvidenceRoute,
  uploadWorkAccidentEvidenceRoute,
} from './routes';

type CaseAddress = { clientId: string; caseId: string };
type EvidenceAddress = CaseAddress & { fileId: string };

async function findEvidence(db: DataClient, { clientId, caseId, fileId }: EvidenceAddress) {
  const { data, error } = await db
    .from('work_accident_evidence_files')
    .select('*')
    .eq('client_id', clientId)
    .eq('case_id', caseId)
    .eq('id', fileId)
    .maybeSingle();
  if (error) throw workAccidentDatabaseError(error, 'read accident evidence');
  if (!data) throw new ApiError('not_found', 'This evidence does not exist in the accident case.');
  return data;
}

function evidencePath(file: Pick<EvidenceRow, 'storage_path'>) {
  if (!file.storage_path) throw new ApiError('internal_error', 'The evidence has no storage path.');
  return file.storage_path;
}

async function removeEvidence(
  c: Context<ApiEnv>,
  { clientId, caseId, fileId }: CaseAddress & { fileId?: string },
  pendingOnly = false
) {
  const store = adminFileStore(c.env);
  const { data: paths, error } = await createDataClient(c, { detached: true }).rpc(
    'delete_work_accident_evidence',
    { p_client_id: clientId, p_case_id: caseId, p_file_id: fileId, p_pending_only: pendingOnly }
  );
  if (error) throw workAccidentDatabaseError(error, 'delete accident evidence');
  await store.removeClientObjects('client-files', paths).catch(() => {
    console.warn('Deleted accident evidence left in Storage');
  });
}

async function uploadEvidence(
  c: Context<ApiEnv>,
  { clientId, caseId }: CaseAddress,
  query: z.infer<typeof uploadWorkAccidentEvidenceQuerySchema>,
  replacesId: string | null
) {
  const db = createDataClient(c);
  await requireWritableClient(db, clientId, { lead: 'refused' });
  const accident = await findWorkAccident(db, clientId, caseId);
  if (accident.ending !== 'none') throw workAccidentClosed();
  const replaced = accident.work_accident_evidence_files.find(({ id }) => id === replacesId);
  if (replacesId && !replaced) throw evidenceUnavailable();
  const purpose = query.purpose ?? replaced?.purpose ?? null;
  if (replaced && purpose !== replaced.purpose) throw invalidStep();
  const route = accident.route_override ?? accident.suggested_route;
  if (
    (!replaced &&
      (purpose === 'itm_report' || purpose === 'inspector_document') &&
      route !== 'itm') ||
    (!replaced && purpose === 'minor_report' && route !== 'minor') ||
    (purpose === 'medical_certificate' && accident.start !== 'medical_certificate')
  )
    throw invalidStep();
  const reportNumber = query.reportNumber ?? replaced?.report_number ?? null;
  const reportReceivedOn = query.reportReceivedOn ?? replaced?.report_received_on ?? null;
  if (
    purpose === 'itm_report'
      ? !reportNumber ||
        !reportReceivedOn ||
        reportReceivedOn < romanianCalendarDay(accident.occurred_at) ||
        reportReceivedOn > romanianCalendarDay(new Date())
      : reportNumber || reportReceivedOn
  ) {
    throw new ApiError('validation_error', 'Enter the ITM report number and a valid receipt date.');
  }
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const type = checkedClientFileType(query.fileName, bytes);
  if (purpose === 'minor_report' && !workAccidentMinorReportFileTypes.includes(type)) {
    throw new ApiError(
      'validation_error',
      'Upload the minor accident report as a PDF, JPEG, PNG or .docx file.',
      undefined,
      clientFileErrorReasons.typeNotAllowed
    );
  }
  const { organizationId, userId } = c.get('membership');
  const admin = createLastingAdminClient(c);
  const store = adminFileStore(c.env);
  const digest = await sha256(bytes);
  const { data: file, error } = await db
    .from('work_accident_evidence_files')
    .insert({
      organization_id: organizationId,
      client_id: clientId,
      case_id: caseId,
      replaces_id: replacesId,
      original_file_name: query.fileName,
      explanation: query.explanation,
      dossier_section: query.dossierSection ?? replaced?.dossier_section ?? null,
      purpose,
      report_number: reportNumber,
      report_received_on: reportReceivedOn,
      mime_type: type,
      sha256: digest,
      size_bytes: bytes.length,
    })
    .select('*')
    .single();
  if (error) throw workAccidentDatabaseError(error, 'reserve accident evidence');
  try {
    const path = evidencePath(file);
    const objectId = await store.writeClientFile(path, bytes, type);
    const stored = await store.clientFileFacts(path, bytes.length);
    if (stored.sizeBytes !== bytes.length || stored.sha256 !== digest) {
      throw new ApiError('service_unavailable', 'The stored evidence differs from the upload.');
    }
    const { data, error } = await admin
      .rpc('publish_work_accident_evidence', {
        p_organization_id: organizationId,
        p_client_id: clientId,
        p_case_id: caseId,
        p_file_id: file.id,
        p_member_id: userId,
        p_object_id: objectId,
        p_path: path,
        p_sha256: stored.sha256,
        p_size_bytes: stored.sizeBytes,
        p_mime_type: type,
        p_replaces_id: replacesId ?? undefined,
      })
      .single();
    if (error) throw workAccidentDatabaseError(error, 'publish accident evidence');
    if (data.backup_version_id) backupProducer(c)(data.backup_version_id);
    return { file: toEvidence(data.evidence) };
  } catch (failure) {
    try {
      // A timeout can hide a commit. Only deletion of a still-pending row releases its bytes.
      await removeEvidence(c, { clientId, caseId, fileId: file.id }, true);
    } catch (cleanup) {
      console.warn('Accident evidence cleanup failed', failureLabel(cleanup));
    }
    throw failure;
  }
}

export const uploadWorkAccidentEvidence: RouteHandler<
  typeof uploadWorkAccidentEvidenceRoute,
  ApiEnv
> = async (c) => {
  return c.json(await uploadEvidence(c, c.req.valid('param'), c.req.valid('query'), null), 201);
};

export const replaceWorkAccidentEvidence: RouteHandler<
  typeof replaceWorkAccidentEvidenceRoute,
  ApiEnv
> = async (c) => {
  const ids = c.req.valid('param');
  return c.json(await uploadEvidence(c, ids, c.req.valid('query'), ids.fileId), 201);
};

export const downloadWorkAccidentEvidence: RouteHandler<
  typeof downloadWorkAccidentEvidenceRoute,
  ApiEnv
> = async (c) => {
  const file = await findEvidence(createDataClient(c), c.req.valid('param'));
  if (!file.ready_at || file.deleting_at) throw evidenceUnavailable();
  const expiresInSeconds = 600;
  const url = await createFileStore(c).clientFileDownloadLink(
    evidencePath(file),
    file.original_file_name,
    expiresInSeconds
  );
  return c.json({ url, expiresInSeconds }, 200);
};

export const deleteWorkAccidentEvidence: RouteHandler<
  typeof deleteWorkAccidentEvidenceRoute,
  ApiEnv
> = async (c) => {
  const ids = c.req.valid('param');
  const db = createDataClient(c);
  await requireWritableClient(db, ids.clientId, { lead: 'refused' });
  const file = await findEvidence(db, ids);
  if (file.locked_at) throw evidenceLocked();
  await removeEvidence(c, ids);
  return c.body(null, 204);
};

export const deleteWorkAccident: RouteHandler<typeof deleteWorkAccidentRoute, ApiEnv> = async (
  c
) => {
  const { clientId, caseId } = c.req.valid('param');
  const db = createDataClient(c);
  await requireWritableClient(db, clientId, { lead: 'refused' });
  const { error: prepared } = await db.rpc('prepare_work_accident_delete', {
    p_client_id: clientId,
    p_case_id: caseId,
  });
  if (prepared) throw workAccidentDatabaseError(prepared, 'prepare accident deletion');
  const documents = await everyRow(
    (from, to) =>
      db
        .from('client_documents')
        .select('id')
        .eq('client_id', clientId)
        .eq('work_accident_case_id', caseId)
        .order('id')
        .range(from, to),
    'list accident documents to delete'
  );
  const store = createAdminFileStore(c);
  const clientFolder = `${c.get('membership').organizationId}/${clientId}`;
  await store.removeWorkAccidentFolder(
    workAccidentStatementsBucket,
    `${clientFolder}/work-accidents/${caseId}/statements`
  );
  for (const { id } of documents) {
    await store.removeWorkAccidentFolder('documents', `${clientFolder}/${id}`);
  }
  await removeEvidence(c, { clientId, caseId });
  const { data, error } = await db
    .from('work_accident_cases')
    .delete()
    .eq('client_id', clientId)
    .eq('id', caseId)
    .not('deleting_at', 'is', null)
    .select('id')
    .maybeSingle();
  if (error) throw workAccidentDatabaseError(error, 'delete accident case');
  if (!data) throw workAccidentNotFound();
  return c.body(null, 204);
};
