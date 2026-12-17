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

import { createDataClient, type DataClient, everyRow } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError, failureLabel } from '../../lib/errors';
import { createAdminFileStore, createFileStore, type FileStore } from '../../lib/files';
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

async function markForDeletion(db: DataClient, file: EvidenceRow) {
  if (file.locked_at) throw evidenceLocked();
  if (file.deleting_at) return;
  const { error } = await db
    .from('work_accident_evidence_files')
    .update({ deleting_at: new Date().toISOString() })
    .eq('id', file.id)
    .is('deleting_at', null);
  if (error) throw workAccidentDatabaseError(error, 'mark accident evidence for deletion');
}

function evidencePath(file: Pick<EvidenceRow, 'storage_path'>) {
  if (!file.storage_path) throw new ApiError('internal_error', 'The evidence has no storage path.');
  return file.storage_path;
}

async function removeEvidence(
  db: DataClient,
  store: FileStore,
  files: readonly Pick<EvidenceRow, 'id' | 'storage_path'>[]
) {
  const paths = files.map(evidencePath);
  await store.removeClientObjects('client-files', paths);
  for (let offset = 0; offset < files.length; offset += 100) {
    const { error } = await db
      .from('work_accident_evidence_files')
      .delete()
      .in(
        'id',
        files.slice(offset, offset + 100).map((file) => file.id)
      );
    if (error) throw workAccidentDatabaseError(error, 'delete accident evidence');
  }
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
  const store = createFileStore(c);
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
  const { data: file, error } = await db
    .from('work_accident_evidence_files')
    .insert({
      organization_id: c.get('membership').organizationId,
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
      sha256: await sha256(bytes),
      size_bytes: bytes.length,
    })
    .select('*')
    .single();
  if (error) throw workAccidentDatabaseError(error, 'reserve accident evidence');
  try {
    await store.writeClientFile(evidencePath(file), bytes, type);
    const ready = await db
      .from('work_accident_evidence_files')
      .update({ ready_at: new Date().toISOString() })
      .eq('id', file.id)
      .select('*')
      .single();
    if (ready.error) throw workAccidentDatabaseError(ready.error, 'publish accident evidence');
    return { file: toEvidence(ready.data) };
  } catch (failure) {
    try {
      const cleanupDb = createDataClient(c, { detached: true });
      // A timeout can hide a committed upload. Only an unpublished reservation can be discarded.
      const cleanup = await cleanupDb
        .from('work_accident_evidence_files')
        .update({ deleting_at: new Date().toISOString() })
        .eq('id', file.id)
        .is('ready_at', null)
        .is('deleting_at', null)
        .select('id')
        .maybeSingle();
      if (cleanup.error) throw workAccidentDatabaseError(cleanup.error, 'discard pending evidence');
      if (cleanup.data) {
        await removeEvidence(cleanupDb, createFileStore(c, { detached: true }), [file]);
      }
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
  await markForDeletion(db, file);
  await removeEvidence(db, createFileStore(c), [file]);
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
  const files = await everyRow(
    (from, to) =>
      db
        .from('work_accident_evidence_files')
        .select('id, storage_path')
        .eq('client_id', clientId)
        .eq('case_id', caseId)
        .order('id')
        .range(from, to),
    'list accident evidence to delete'
  );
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
  await removeEvidence(db, createFileStore(c), files);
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
