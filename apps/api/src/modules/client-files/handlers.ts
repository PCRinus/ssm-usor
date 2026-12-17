import type { RouteHandler } from '@hono/zod-openapi';
import {
  type ClientFile,
  clientFileErrorReasons,
  type ClientFileType,
  type ImportKind,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import type { Database } from '../../database.types';
import { createLastingAdminClient } from '../../lib/admin-db';
import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { backupProducer } from '../../lib/file-backups';
import { adminFileStore, createFileStore } from '../../lib/files';
import { sha256 } from '../../lib/hash';
import { requireOffersFor } from '../../lib/offers';
import { sentColumns } from '../../lib/partial-update';
import { requireClient, requireWritableClient } from '../clients/lookup';
import { checkedClientFileType, splitFileName } from './file-type';
import type {
  deleteClientFileRoute,
  listClientFilesRoute,
  setClientFileOwnersOnlyRoute,
  updateClientFileRoute,
  uploadClientFileRoute,
} from './routes';

// The policies decide who sees and who changes a file (ADR 013). The handlers check the
// same rules first only to answer 403 and 409 where the database would match no row.

type FileRow = Pick<
  Database['public']['Tables']['client_files']['Row'],
  | 'id'
  | 'name'
  | 'note'
  | 'owners_only'
  | 'original_file_name'
  | 'mime_type'
  | 'size_bytes'
  | 'sha256'
  | 'storage_path'
  | 'uploaded_by'
  | 'import_id'
  | 'import_path'
  | 'created_at'
  | 'updated_at'
> & {
  employees: { id: string; last_name: string; first_name: string } | null;
  import_files: { state: string; reason: string | null }[];
  imports: { kind: ImportKind } | null;
};

const fileColumns =
  'id, name, note, owners_only, original_file_name, mime_type, size_bytes, sha256, storage_path, uploaded_by, import_id, import_path, created_at, updated_at, employees(id, last_name, first_name), import_files!import_files_client_file_id_fkey(state, reason), imports!client_files_import_in_organization(kind)';

const isOwner = (c: Context<ApiEnv>) => c.get('membership').role === 'owner';

const canChange = (c: Context<ApiEnv>, row: FileRow) =>
  isOwner(c) || (row.uploaded_by !== null && row.uploaded_by === c.get('user').id);

async function uploaderNames(db: DataClient, rows: FileRow[]) {
  const ids = [...new Set(rows.flatMap((row) => (row.uploaded_by ? [row.uploaded_by] : [])))];
  if (ids.length === 0) return new Map<string, string>();
  const { data, error } = await db.from('profiles').select('user_id, full_name').in('user_id', ids);
  if (error) throw fromDatabaseError(error, 'read uploader names');
  return new Map(data.map((profile) => [profile.user_id, profile.full_name]));
}

function toClientFile(c: Context<ApiEnv>, row: FileRow, names: Map<string, string>): ClientFile {
  return {
    id: row.id,
    name: row.name,
    note: row.note,
    ownersOnly: row.owners_only,
    employee: row.employees
      ? {
          id: row.employees.id,
          lastName: row.employees.last_name,
          firstName: row.employees.first_name,
        }
      : null,
    originalFileName: row.original_file_name,
    mimeType: row.mime_type as ClientFileType,
    sizeBytes: row.size_bytes,
    sha256: row.sha256,
    uploadedBy: row.uploaded_by
      ? { id: row.uploaded_by, fullName: names.get(row.uploaded_by) ?? null }
      : null,
    canChange: canChange(c, row),
    importId: row.import_id,
    importPath: row.import_path,
    importKind: row.imports?.kind ?? null,
    importRead: row.import_id ? (row.import_files[0]?.state ?? 'read') === 'read' : null,
    importReason:
      row.import_id && row.import_files[0]?.state !== 'read'
        ? (row.import_files[0]?.reason ?? null)
        : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function present(c: Context<ApiEnv>, db: DataClient, row: FileRow) {
  return toClientFile(c, row, await uploaderNames(db, [row]));
}

async function findFile(db: DataClient, clientId: string, fileId: string) {
  const { data, error } = await db
    .from('client_files')
    .select(fileColumns)
    .eq('id', fileId)
    .eq('client_id', clientId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'find client file');
  if (!data) throw new ApiError('not_found', 'This file does not exist under this client.');
  return data;
}

async function requireEmployee(db: DataClient, clientId: string, employeeId: string) {
  const { data, error } = await db
    .from('employees')
    .select('id')
    .eq('id', employeeId)
    .eq('client_id', clientId)
    .is('archived_at', null)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'find employee');
  if (!data) {
    throw new ApiError('validation_error', 'This employee does not exist under this client.', [
      { path: 'employeeId', message: 'This employee does not exist under this client.' },
    ]);
  }
}

function requireChangeable(c: Context<ApiEnv>, row: FileRow) {
  if (!canChange(c, row)) {
    throw new ApiError(
      'forbidden',
      'Only the member who uploaded a file, or an owner, changes it.'
    );
  }
}

const leadOwnersOnly = () =>
  ApiError.conflict(
    clientFileErrorReasons.leadOwnersOnly,
    'The files of a lead are for owners only until it is promoted.'
  );

export const listClientFiles: RouteHandler<typeof listClientFilesRoute, ApiEnv> = async (c) => {
  const { clientId } = c.req.valid('param');
  const { employeeId } = c.req.valid('query');
  const db = createDataClient(c);
  await requireClient(db, clientId);
  const files = db.from('client_files').select(fileColumns).eq('client_id', clientId);
  const { data, error } = await (
    employeeId ? files.eq('employee_id', employeeId) : files.is('employee_id', null)
  )
    .order('created_at', { ascending: false })
    .order('id');
  if (error) throw fromDatabaseError(error, 'list client files');
  // Ten minutes: the list puts each link on a real anchor and fetches itself again before they
  // expire; a phone may sleep in between.
  const expiresInSeconds = 600;
  const [names, links] = await Promise.all([
    uploaderNames(db, data),
    createFileStore(c).clientFileLinks(
      data.map((row) => row.storage_path),
      expiresInSeconds
    ),
  ]);
  return c.json(
    {
      items: data.map((row) => ({
        ...toClientFile(c, row, names),
        link: {
          url: links.get(row.storage_path)!,
          fileName: downloadName(row.original_file_name),
          disposition: shownInline.has(row.mime_type)
            ? ('inline' as const)
            : ('attachment' as const),
          expiresInSeconds,
        },
      })),
    },
    200
  );
};

export const uploadClientFile: RouteHandler<typeof uploadClientFileRoute, ApiEnv> = async (c) => {
  const { clientId } = c.req.valid('param');
  const query = c.req.valid('query');
  // The body is the file itself, not JSON, so it is read here rather than validated above.
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const type = checkedClientFileType(query.fileName, bytes);
  const db = createDataClient(c);
  const client = await requireWritableClient(db, clientId);
  await requireOffersFor(db, client);
  const asked = query.ownersOnly === 'true';
  if (asked && !isOwner(c)) {
    throw new ApiError('forbidden', 'Only an owner keeps a file for owners only.');
  }
  if (query.employeeId) await requireEmployee(db, clientId, query.employeeId);
  const { stem, extension } = splitFileName(query.fileName);
  const { organizationId, userId } = c.get('membership');
  const admin = createLastingAdminClient(c);
  const store = adminFileStore(c.env);
  const id = crypto.randomUUID();
  const path = `${organizationId}/${client.id}/${id}.${extension === 'jpeg' ? 'jpg' : extension}`;
  const digest = await sha256(bytes);
  const { error } = await db.from('client_files').insert({
    id,
    organization_id: organizationId,
    client_id: client.id,
    employee_id: query.employeeId ?? null,
    name: query.name ?? (stem.trim().slice(0, 200).trim() || query.fileName.slice(0, 200)),
    note: query.note || null,
    owners_only: asked || client.stage === 'lead',
    original_file_name: query.fileName,
    mime_type: type,
    size_bytes: bytes.length,
    sha256: digest,
    uploaded_by: c.get('user').id,
  });
  if (error) throw fromDatabaseError(error, 'reserve client file');

  let objectId: string | undefined;
  try {
    objectId = await store.writeClientFile(path, bytes, type);
    const published = await admin
      .rpc('publish_client_file', {
        p_organization_id: organizationId,
        p_client_id: client.id,
        p_file_id: id,
        p_member_id: userId,
        p_object_id: objectId,
        p_path: path,
        p_sha256: digest,
        p_size_bytes: bytes.length,
        p_mime_type: type,
      })
      .single();
    if (published.error) throw fromDatabaseError(published.error, 'publish client file');
    if (published.data.backup_version_id) backupProducer(c)(published.data.backup_version_id);
  } catch (failure) {
    try {
      // A lost response can hide a commit. Only a delete that wins the row lock while
      // the reservation is still pending authorizes discarding this upload.
      const discarded = await admin
        .from('client_files')
        .delete()
        .eq('storage_path', path)
        .is('import_id', null)
        .is('ready_at', null)
        .select('id')
        .maybeSingle();
      if (discarded.error) throw fromDatabaseError(discarded.error, 'discard pending client file');
      if (discarded.data && objectId) await store.removeClientFile(path);
    } catch {
      console.warn('Pending client file cleanup failed');
    }
    throw failure;
  }
  return c.json({ file: await present(c, db, await findFile(db, client.id, id)) }, 201);
};

export const updateClientFile: RouteHandler<typeof updateClientFileRoute, ApiEnv> = async (c) => {
  const { clientId, fileId } = c.req.valid('param');
  const body = c.req.valid('json');
  const db = createDataClient(c);
  const current = await findFile(db, clientId, fileId);
  requireChangeable(c, current);
  const changes = sentColumns({
    name: body.name,
    note: body.note === undefined ? undefined : body.note || null,
  });
  if (Object.keys(changes).length === 0)
    return c.json({ file: await present(c, db, current) }, 200);
  const { data, error } = await db
    .from('client_files')
    .update(changes)
    .eq('id', fileId)
    .eq('client_id', clientId)
    .select(fileColumns)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'update client file');
  if (!data) throw new ApiError('not_found', 'This file does not exist under this client.');
  return c.json({ file: await present(c, db, data) }, 200);
};

export const setClientFileOwnersOnly: RouteHandler<
  typeof setClientFileOwnersOnlyRoute,
  ApiEnv
> = async (c) => {
  const { clientId, fileId } = c.req.valid('param');
  const { ownersOnly } = c.req.valid('json');
  const db = createDataClient(c);
  await findFile(db, clientId, fileId);
  const { data, error } = await db
    .from('client_files')
    .update({ owners_only: ownersOnly })
    .eq('id', fileId)
    .eq('client_id', clientId)
    .select(fileColumns)
    .maybeSingle();
  if (error?.code === 'CFL01') throw leadOwnersOnly();
  if (error) throw fromDatabaseError(error, 'set client file visibility');
  if (!data) throw new ApiError('not_found', 'This file does not exist under this client.');
  return c.json({ file: await present(c, db, data) }, 200);
};

const shownInline = new Set<string>(['application/pdf', 'image/jpeg', 'image/png']);

// `/files/download` takes a name of at most 200 characters; the extension is what must stay.
function downloadName(fileName: string) {
  if (fileName.length <= 200) return fileName;
  const { stem, extension } = splitFileName(fileName);
  return `${stem.slice(0, 199 - extension.length)}.${extension}`;
}

export const deleteClientFile: RouteHandler<typeof deleteClientFileRoute, ApiEnv> = async (c) => {
  const { clientId, fileId } = c.req.valid('param');
  const db = createDataClient(c);
  const file = await findFile(db, clientId, fileId);
  requireChangeable(c, file);
  await requireOffersFor(db, await requireWritableClient(db, clientId));
  const store = adminFileStore(c.env);
  const { data, error } = await db
    .rpc('delete_client_file', {
      p_client_id: clientId,
      p_file_id: fileId,
    })
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'delete client file');
  if (!data) throw new ApiError('not_found', 'This file does not exist under this client.');
  if (data.remove_path === file.storage_path) {
    await store.removeClientFile(file.storage_path).catch(() => {
      console.warn('Deleted client file left in Storage');
    });
  }
  return c.body(null, 204);
};
