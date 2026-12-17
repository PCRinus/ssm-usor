import type { Context } from 'hono';

import { type AdminClient, createAdminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { backupProducer } from '../../lib/file-backups';
import { createAdminFileStore, createFileStore, type FileStore } from '../../lib/files';
import { sha256 } from '../../lib/hash';
import { workAccidentClosed } from '../work-accidents/errors';
import type { Actor, RevisionRow, Tables } from './rows';

export type RevisionFiles = FileStore & {
  publisher: () => {
    db: AdminClient;
    storage: FileStore;
    enqueue: (id: string) => void | Promise<unknown>;
    jobId?: string;
  };
};

export function revisionFiles(c: Context<ApiEnv>): RevisionFiles {
  return {
    ...createFileStore(c),
    publisher: () => ({
      db: createAdminClient(c),
      storage: createAdminFileStore(c),
      enqueue: backupProducer(c),
    }),
  };
}

type Target = { documentId: string; clientId: string; revision: number; draft?: RevisionRow };

export async function uploadRevisionFile(
  storage: FileStore,
  actor: Pick<Actor, 'organizationId'>,
  target: Target,
  bytes: Uint8Array,
  format: 'docx' | 'pdf' | 'signed.pdf'
) {
  const name = `${target.revision}-${crypto.randomUUID().replaceAll('-', '')}.${format}`;
  const path = `${actor.organizationId}/${target.clientId}/${target.documentId}/${name}`;
  const digest = await sha256(bytes);
  const id = await storage.writeRevisionFile(path, bytes);
  return { path, id, sha256: digest, size: bytes.byteLength };
}

export class DraftChanged extends ApiError {
  constructor() {
    super('conflict', 'This draft has changed.');
  }
}

export function publicationError(error: { code: string; message: string }) {
  if (error.code === 'DOC01') return new ApiError('not_found', 'This draft no longer exists.');
  if (error.code === 'DOC02') return new DraftChanged();
  if (error.code === 'WAC07') {
    return ApiError.conflict(
      'dossier_stale',
      'Documentele din dosar s-au schimbat. Regenerează dosarul înainte de emitere.'
    );
  }
  if (error.code === 'WAC01') return workAccidentClosed();
  return fromDatabaseError(error, 'publish document revision');
}

export async function removeReleasedFile(storage: FileStore, path: string | null) {
  if (path) {
    await storage.removeDocument(path).catch(() => {
      console.warn({ event: 'document_cleanup_failed' });
    });
  }
}

export async function discardRejectedUpload(
  storage: FileStore,
  path: string,
  status: number,
  code: string
) {
  // A lost response can hide a commit. These two refusals precede publication.
  if (status === 400 && (code === 'DOC01' || code === 'DOC02')) {
    await removeReleasedFile(storage, path);
  }
}

type RevisionFields = Pick<
  Tables['document_revisions']['Insert'],
  | 'template_version_id'
  | 'generation_id'
  | 'data_snapshot'
  | 'duty_fingerprints'
  | 'edited_at'
  | 'edited_by'
>;

export async function publishDraft(
  files: RevisionFiles,
  actor: Actor,
  target: Target,
  fields: RevisionFields,
  bytes: Uint8Array,
  format: 'docx' | 'pdf' = 'docx'
) {
  const { db, storage, enqueue, jobId } = files.publisher();
  const file = await uploadRevisionFile(storage, actor, target, bytes, format);
  const { draft } = target;
  const { data, error, status } = await db
    .rpc('publish_document_draft', {
      p_member_id: actor.userId,
      p_job_id: jobId,
      p_expected_path: draft?.docx_path ?? draft?.pdf_path ?? undefined,
      p_draft: {
        id: draft?.id,
        document_id: target.documentId,
        revision: target.revision,
        ...fields,
        ...(format === 'docx' ? { docx_path: file.path } : { pdf_path: file.path }),
        draft_object_id: file.id,
        draft_sha256: file.sha256,
        draft_size_bytes: file.size,
      },
    })
    .single();
  if (error) {
    await discardRejectedUpload(storage, file.path, status, error.code);
    throw publicationError(error);
  }
  if (data.backup_version_id) await enqueue(data.backup_version_id);
  await removeReleasedFile(storage, data.remove_path);
  return data.revision_id;
}
