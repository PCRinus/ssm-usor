import { workAccidentStatementsBucket } from '@ssm-usor/contracts';
import { createClient } from '@supabase/supabase-js';
import type { Context } from 'hono';

import type { Database } from '../database.types';
import { secretKeySchema } from './admin-db';
import { supabaseConfigOf, timedFetch } from './db';
import type { ApiEnv } from './env';
import { ApiError } from './errors';

// Every file the API touches goes through here, so where files live stays one decision
// (ADR 005: Supabase Storage today, anything that speaks S3 tomorrow). The client acts as the
// verified user: the policies on storage.objects are the authorization layer.

const templatesBucket = 'document-templates';
const documentsBucket = 'documents';
const clientFilesBucket = 'client-files';
const billingInvoicesBucket = 'billing-invoices';
const importsBucket = 'imports';
const importCopiesBucket = 'import-copies';
const organizationExportsBucket = 'organization-exports';
const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const immutableBuiltInTemplatePath = /^built-in\/[a-z][a-z0-9_]{1,59}\/[0-9a-f]{64}\.docx$/;
const templateCacheMaxEntries = 48;
const templateCacheMaxBytes = 16 * 1024 * 1024;
const templateCacheMaxEntryBytes = 4 * 1024 * 1024;

const builtInTemplateCache = new Map<string, Uint8Array>();
let builtInTemplateCacheBytes = 0;

export const isImmutableBuiltInTemplatePath = (path: string) =>
  immutableBuiltInTemplatePath.test(path);

export function clearBuiltInTemplateCache() {
  builtInTemplateCache.clear();
  builtInTemplateCacheBytes = 0;
}

function getCachedTemplate(key: string): Uint8Array | null {
  const hit = builtInTemplateCache.get(key);
  if (!hit) return null;
  builtInTemplateCache.delete(key);
  builtInTemplateCache.set(key, hit);
  return new Uint8Array(hit);
}

function setCachedTemplate(key: string, bytes: Uint8Array) {
  if (bytes.byteLength > templateCacheMaxEntryBytes) return;
  const existing = builtInTemplateCache.get(key);
  if (existing) {
    builtInTemplateCacheBytes -= existing.byteLength;
    builtInTemplateCache.delete(key);
  }
  const copy = new Uint8Array(bytes);
  builtInTemplateCache.set(key, copy);
  builtInTemplateCacheBytes += copy.byteLength;
  while (
    builtInTemplateCache.size > templateCacheMaxEntries ||
    builtInTemplateCacheBytes > templateCacheMaxBytes
  ) {
    const oldest = builtInTemplateCache.entries().next().value;
    if (!oldest) break;
    builtInTemplateCache.delete(oldest[0]);
    builtInTemplateCacheBytes -= oldest[1].byteLength;
  }
}

function workerDefaultCache(): Cache | null {
  if (typeof caches === 'undefined' || !('default' in caches)) return null;
  return (caches as unknown as { default?: Cache }).default ?? null;
}

function templateEdgeCacheKey(supabaseUrl: string, path: string) {
  return new Request(`https://built-in-template.cache/${encodeURIComponent(supabaseUrl)}/${path}`);
}

type CacheWaitUntil = (work: Promise<unknown>) => void;

function waitUntilOf(c: Context<ApiEnv>): CacheWaitUntil | undefined {
  try {
    const ctx = c.executionCtx;
    return (work) => ctx.waitUntil(work);
  } catch {
    return undefined;
  }
}

export function createFileStore(c: Context<ApiEnv>, options?: { detached?: boolean }) {
  const config = supabaseConfigOf(c.env);
  return fileStore(
    c.env,
    options?.detached ? undefined : c.req.raw.signal,
    config.SUPABASE_PUBLISHABLE_KEY,
    `Bearer ${c.get('accessToken')}`,
    waitUntilOf(c)
  );
}

// The policies do not apply to the secret key: for the return link, where nobody is signed
// in, and where every path comes from the token's own send; for the queue consumer, where
// every path comes from a document of the job's own organization.
export function createAdminFileStore(c: Context<ApiEnv>) {
  return adminFileStore(c.env, c.req.raw.signal, waitUntilOf(c));
}

export function adminFileStore(
  env: ApiEnv['Bindings'],
  signal?: AbortSignal,
  waitUntil?: CacheWaitUntil
) {
  const secretKey = secretKeySchema.safeParse(env.SUPABASE_SECRET_KEY);
  if (!secretKey.success) throw new ApiError('service_unavailable');
  return fileStore(env, signal, secretKey.data, `Bearer ${secretKey.data}`, waitUntil);
}

function parseContentLength(header: string | null): number | null {
  if (!header || !/^\d+$/.test(header.trim())) return null;
  const parsed = Number(header.trim());
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

async function readRemainingChunks(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  initialChunks: Uint8Array[],
  initialLength: number,
  maxBytes: number
): Promise<Uint8Array> {
  const chunks = initialChunks;
  let length = initialLength;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      throw ApiError.conflict('dossier_too_large', 'The dossier exceeds its file size limit.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

const signBatchSize = 100;

function fileStore(
  env: ApiEnv['Bindings'],
  signal: AbortSignal | undefined,
  key: string,
  authorization: string,
  waitUntil?: CacheWaitUntil
) {
  const config = supabaseConfigOf(env);
  const storage = createClient<Database>(config.SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      headers: { Authorization: authorization },
      // Files are larger than rows: the biggest template is about a megabyte.
      fetch: timedFetch(20_000, signal),
    },
  }).storage;

  const fetchFile = timedFetch(20_000, signal);

  // Not `download()`: that reads the object by its path, and the CDN in front of Storage
  // keeps such a read for up to an hour, invalidating it up to a minute after the object
  // changes (https://supabase.com/docs/guides/storage/cdn/smart-cdn). A draft is read back
  // seconds after the editor saved it, and issuing from the previous bytes once locked a
  // contract with old prices. A signed URL is new every time, so it is never in that cache.
  async function read(bucket: string, path: string, context: string, maxBytes?: number) {
    const { data, error } = await storage.from(bucket).createSignedUrl(path, 60);
    if (error || !data) throw fileError(context, error);
    return readSigned(data.signedUrl, context, maxBytes);
  }

  async function readSigned(signedUrl: string, context: string, maxBytes?: number) {
    const response = await fetchFile(signedUrl);
    if (!response.ok) throw fileError(context, { status: response.status });
    const declaredLength = parseContentLength(response.headers.get('content-length'));
    if (maxBytes !== undefined && declaredLength !== null && declaredLength > maxBytes) {
      await response.body?.cancel();
      throw ApiError.conflict('dossier_too_large', 'The dossier exceeds its file size limit.');
    }
    if (maxBytes === undefined || !response.body) {
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (maxBytes !== undefined && bytes.byteLength > maxBytes) {
        throw ApiError.conflict('dossier_too_large', 'The dossier exceeds its file size limit.');
      }
      return bytes;
    }

    const reader = response.body.getReader();
    // Preallocate a single buffer when Content-Length is known so large reads do not hold both
    // the raw chunks and an assembled copy at the same time.
    if (declaredLength !== null) {
      const buffer = new Uint8Array(declaredLength);
      let offset = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.byteLength > maxBytes) {
          await reader.cancel();
          throw ApiError.conflict('dossier_too_large', 'The dossier exceeds its file size limit.');
        }
        if (offset + value.byteLength > buffer.byteLength) {
          return readRemainingChunks(
            reader,
            [buffer.subarray(0, offset), value],
            offset + value.byteLength,
            maxBytes
          );
        }
        buffer.set(value, offset);
        offset += value.byteLength;
      }
      return offset === buffer.byteLength ? buffer : buffer.slice(0, offset);
    }

    return readRemainingChunks(reader, [], 0, maxBytes);
  }

  /**
   * For reading many files of a bucket: name each one with its limit, then call what comes back.
   * The first read of each hundred signs all of them in one request, so a file costs one round
   * trip instead of two. The links last an hour, longer than a queue message may run.
   */
  function batchReader(bucket: string, context: string) {
    const paths: string[] = [];
    const batches: Promise<Map<string | null, string>>[] = [];

    async function signBatch(start: number) {
      const { data } = await storage
        .from(bucket)
        .createSignedUrls(paths.slice(start, start + signBatchSize), 3600);
      return new Map(
        (data ?? []).flatMap((link) =>
          link.error || !link.signedUrl ? [] : [[link.path, link.signedUrl] as const]
        )
      );
    }

    return (path: string, maxBytes: number) => {
      const batch = Math.floor((paths.push(path) - 1) / signBatchSize);
      return async () => {
        batches[batch] ??= signBatch(batch * signBatchSize);
        const link = (await batches[batch]).get(path);
        // Signed alone, a file the batch could not sign answers its own error.
        return link ? readSigned(link, context, maxBytes) : read(bucket, path, context, maxBytes);
      };
    };
  }

  async function listAll(
    bucket: string,
    folder: string,
    context: string
  ): Promise<{ path: string; size: number | null }[]> {
    const objects: { path: string; size: number | null }[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await storage.from(bucket).list(folder, { limit: 1000, offset });
      if (error || !data) throw fileError(context, error);
      for (const entry of data) {
        const path = `${folder}/${entry.name}`;
        if (entry.id === null) objects.push(...(await listAll(bucket, path, context)));
        else {
          const size = (entry.metadata as { size?: unknown } | null)?.size;
          objects.push({ path, size: typeof size === 'number' ? size : null });
        }
      }
      if (data.length < 1000) return objects;
    }
  }

  async function removeObjects(bucket: string, paths: string[], context = 'remove client objects') {
    let failure: ApiError | undefined;
    // Callers may hold the only list of these paths, so one failed batch must not skip the rest.
    for (let start = 0; start < paths.length; start += 100) {
      const { error } = await storage.from(bucket).remove(paths.slice(start, start + 100));
      if (error) failure = fileError(context, error);
    }
    if (failure) throw failure;
  }

  // storage-js puts `download` through URLSearchParams and then runs encodeURI over the whole
  // URL, turning `%` into `%25` so browsers save mangled file names. Sign without `download`
  // and append it once here instead.
  async function signedDownloadLink(
    bucket: string,
    path: string,
    fileName: string,
    expiresInSeconds: number,
    context: string
  ) {
    const { data, error } = await storage.from(bucket).createSignedUrl(path, expiresInSeconds);
    if (error || !data) throw fileError(context, error);
    const separator = data.signedUrl.includes('?') ? '&' : '?';
    return `${data.signedUrl}${separator}download=${encodeURIComponent(fileName)}`;
  }

  async function readTemplate(path: string) {
    if (!isImmutableBuiltInTemplatePath(path)) {
      return read(templatesBucket, path, 'read template');
    }
    const memoryKey = `${config.SUPABASE_URL}\0${path}`;
    const memoryHit = getCachedTemplate(memoryKey);
    if (memoryHit) return memoryHit;

    const edgeCache = workerDefaultCache();
    const edgeKey = edgeCache ? templateEdgeCacheKey(config.SUPABASE_URL, path) : null;
    if (edgeCache && edgeKey) {
      const edgeBytes = await Promise.resolve()
        .then(async () => {
          const edgeHit = await edgeCache.match(edgeKey);
          return edgeHit?.ok ? new Uint8Array(await edgeHit.arrayBuffer()) : null;
        })
        .catch(() => null);
      if (edgeBytes) {
        setCachedTemplate(memoryKey, edgeBytes);
        return edgeBytes;
      }
    }

    const bytes = await read(templatesBucket, path, 'read template');
    setCachedTemplate(memoryKey, bytes);
    if (edgeCache && edgeKey && bytes.byteLength <= templateCacheMaxEntryBytes) {
      const put = Promise.resolve()
        .then(() =>
          edgeCache.put(
            edgeKey,
            new Response(new Uint8Array(bytes), {
              headers: {
                'Content-Type': docxType,
                'Cache-Control': 'public, max-age=31536000, immutable',
              },
            })
          )
        )
        .catch(() => undefined);
      if (waitUntil) waitUntil(put);
      else await put;
    }
    return bytes;
  }

  return {
    readTemplate,
    readDocument: (path: string, maxBytes?: number) =>
      read(documentsBucket, path, 'read document', maxBytes),
    readClientFile: (path: string, maxBytes: number) =>
      read(clientFilesBucket, path, 'read client file', maxBytes),
    documentBatch: () => batchReader(documentsBucket, 'read document'),
    clientFileBatch: () => batchReader(clientFilesBucket, 'read client file'),
    readWorkAccidentStatement: (path: string, maxBytes: number) =>
      read(workAccidentStatementsBucket, path, 'read accident statement', maxBytes),
    readBillingInvoice: (path: string, maxBytes: number) =>
      read(billingInvoicesBucket, path, 'read billing invoice', maxBytes),

    async writeDocument(path: string, bytes: Uint8Array, options: { replace: boolean }) {
      const { error } = await storage.from(documentsBucket).upload(path, bytes, {
        contentType: path.endsWith('.pdf') ? 'application/pdf' : docxType,
        upsert: options.replace,
      });
      if (error) throw fileError('write document', error);
    },

    async removeDocument(path: string) {
      const { error } = await storage.from(documentsBucket).remove([path]);
      if (error) throw fileError('remove document', error);
    },

    async documentLink(path: string, expiresInSeconds = 60) {
      const { data, error } = await storage
        .from(documentsBucket)
        .createSignedUrl(path, expiresInSeconds);
      if (error || !data) throw fileError('sign document link', error);
      return data.signedUrl;
    },

    /** The row must exist first, the policy checks it; a client file is never replaced. */
    async writeClientFile(path: string, bytes: Uint8Array, contentType: string) {
      const { error } = await storage
        .from(clientFilesBucket)
        .upload(path, bytes, { contentType, upsert: false });
      if (error) throw fileError('write client file', error);
    },

    /** Before the row is deleted: the policy follows it. */
    async removeClientFile(path: string) {
      const { error } = await storage.from(clientFilesBucket).remove([path]);
      if (error) throw fileError('remove client file', error);
    },

    async clientFileDownloadLink(path: string, fileName: string, expiresInSeconds: number) {
      return signedDownloadLink(
        clientFilesBucket,
        path,
        fileName,
        expiresInSeconds,
        'sign client file download'
      );
    },

    async clientFileLinks(paths: string[], expiresInSeconds: number) {
      if (paths.length === 0) return new Map<string, string>();
      const { data, error } = await storage
        .from(clientFilesBucket)
        .createSignedUrls(paths, expiresInSeconds);
      if (error || !data) throw fileError('sign client file links', error);
      const links = new Map<string, string>();
      for (const [index, link] of data.entries()) {
        if (link.error || !link.signedUrl) {
          throw fileError('sign client file links', { message: link.error ?? 'no link' });
        }
        links.set(paths[index]!, link.signedUrl);
      }
      return links;
    },

    /** The bucket has no policies: only the secret key's store reaches it. */
    async writeBillingInvoice(path: string, bytes: Uint8Array) {
      const { error } = await storage
        .from(billingInvoicesBucket)
        .upload(path, bytes, { contentType: 'application/pdf', upsert: true });
      if (error) throw fileError('write billing invoice', error);
    },

    async billingInvoiceLink(path: string, fileName: string, expiresInSeconds = 60) {
      return signedDownloadLink(
        billingInvoicesBucket,
        path,
        fileName,
        expiresInSeconds,
        'sign billing invoice link'
      );
    },

    readImportObject: (path: string) => read(importsBucket, path, 'read import object'),

    /** The import's text and converted files, which only the secret key writes. */
    async writeImportObject(path: string, bytes: Uint8Array, contentType: string) {
      const { error } = await storage
        .from(importsBucket)
        .upload(path, bytes, { contentType, upsert: true });
      if (error) throw fileError('write import object', error);
    },

    async createImportObject(path: string, bytes: Uint8Array, contentType: string) {
      const { error } = await storage
        .from(importsBucket)
        .upload(path, bytes, { contentType, upsert: false });
      if (error && alreadyExists(error)) return false;
      if (error) throw fileError('create import object', error);
      return true;
    },

    async importObjectLink(path: string, expiresInSeconds = 60) {
      const { data, error } = await storage
        .from(importsBucket)
        .createSignedUrl(path, expiresInSeconds);
      if (error || !data) throw fileError('sign import object link', error);
      return data.signedUrl;
    },

    async listImportFolder(folder: string, options?: { search?: string }) {
      const objects: { name: string; size: number | null }[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await storage.from(importsBucket).list(folder, {
          limit: 1000,
          offset,
          ...(options?.search ? { search: options.search } : {}),
        });
        if (error || !data) throw fileError('list import folder', error);
        for (const object of data) {
          const size = (object.metadata as { size?: unknown } | null)?.size;
          objects.push({ name: object.name, size: typeof size === 'number' ? size : null });
        }
        if (data.length < 1000) return objects;
      }
    },

    /** An object already at the target counts as copied, so an interrupted copy can resume. */
    async copyImportObject(
      from: string,
      to: string,
      bucket: 'imports' | 'client-files' | 'import-copies'
    ) {
      const { error } = await storage
        .from(importsBucket)
        .copy(from, to, { destinationBucket: bucket });
      if (error && !alreadyExists(error)) throw fileError('copy import object', error);
    },

    async copyClientFileToImports(from: string, to: string) {
      const { error } = await storage
        .from(clientFilesBucket)
        .copy(from, to, { destinationBucket: importsBucket });
      if (error && !alreadyExists(error)) throw fileError('copy client file to imports', error);
    },

    async removeImportObjects(paths: string[]) {
      for (let start = 0; start < paths.length; start += 100) {
        const { error } = await storage.from(importsBucket).remove(paths.slice(start, start + 100));
        if (error) throw fileError('remove import objects', error);
      }
    },

    /** The bucket has no policies: only the secret key's store reaches it. */
    listImportCopies: async (folder: string) =>
      (await listAll(importCopiesBucket, folder, 'list import copies')).map(({ path }) => path),

    listImportCopyObjects: (folder: string) =>
      listAll(importCopiesBucket, folder, 'list import copy objects'),

    readImportCopy: (path: string) => read(importCopiesBucket, path, 'read import copy'),

    async importCopyLink(path: string, expiresInSeconds = 60) {
      const { data, error } = await storage
        .from(importCopiesBucket)
        .createSignedUrl(path, expiresInSeconds);
      if (error || !data) throw fileError('sign import copy link', error);
      return data.signedUrl;
    },

    async writeImportCopy(path: string, bytes: Uint8Array, contentType: string) {
      const { error } = await storage
        .from(importCopiesBucket)
        .upload(path, bytes, { contentType, upsert: true });
      if (error) throw fileError('write import copy', error);
    },

    async removeImportCopies(paths: string[]) {
      if (paths.length === 0) return;
      for (let start = 0; start < paths.length; start += 100) {
        const { error } = await storage
          .from(importCopiesBucket)
          .remove(paths.slice(start, start + 100));
        if (error) throw fileError('remove import copies', error);
      }
    },

    removeClientObjects: (bucket: ClientObjectBucket, paths: string[]) =>
      removeObjects(bucket, paths),

    readStatementObject: (path: string) =>
      read(workAccidentStatementsBucket, path, 'read accident statement file'),

    /** The row must exist first; the policy follows its state. */
    async writeStatementObject(path: string, bytes: Uint8Array, contentType: string) {
      const { error } = await storage
        .from(workAccidentStatementsBucket)
        .upload(path, bytes, { contentType, upsert: false });
      if (error) throw fileError('write accident statement file', error);
    },

    async writeStatementIdPhoto(path: string, bytes: Uint8Array, contentType: string) {
      const { error } = await storage
        .from(workAccidentStatementsBucket)
        .upload(path, bytes, { contentType, upsert: true });
      if (error) throw error;
    },

    async removeStatementObjects(paths: string[]) {
      await removeObjects(workAccidentStatementsBucket, paths);
    },

    async statementObjectContentType(path: string) {
      const { data, error } = await storage.from(workAccidentStatementsBucket).info(path);
      if (error || !data) throw fileError('read accident statement file info', error);
      return data.contentType ?? null;
    },

    async statementObjectLink(path: string, fileName: string, expiresInSeconds: number) {
      return signedDownloadLink(
        workAccidentStatementsBucket,
        path,
        fileName,
        expiresInSeconds,
        'sign accident statement link'
      );
    },

    async removeWorkAccidentFolder(
      bucket: typeof documentsBucket | typeof workAccidentStatementsBucket,
      folder: string
    ) {
      const objects = await listAll(bucket, folder, 'list accident objects to delete');
      await removeObjects(
        bucket,
        objects.map(({ path }) => path)
      );
    },

    /** The bucket has no policies: only the secret key's store reaches it. */
    async organizationExportDownloadLink(path: string, fileName: string, expiresInSeconds = 60) {
      return signedDownloadLink(
        organizationExportsBucket,
        path,
        fileName,
        expiresInSeconds,
        'sign organization export download link'
      );
    },

    async writeOrganizationExportChunk(path: string, bytes: Uint8Array) {
      const { error } = await storage
        .from(organizationExportsBucket)
        .upload(path, bytes, { contentType: 'application/octet-stream', upsert: false });
      if (error) throw fileError('write organization export chunk', error);
    },

    readOrganizationExportChunk: (path: string) =>
      read(organizationExportsBucket, path, 'read organization export chunk'),

    async removeOrganizationExportObjects(paths: string[]) {
      await removeObjects(organizationExportsBucket, paths, 'remove organization export objects');
    },

    async removeOrganizationExportFolder(folder: string, options?: { keep?: string }) {
      const objects = await listAll(
        organizationExportsBucket,
        folder,
        'list organization export objects to delete'
      );
      const paths = objects.map(({ path }) => path).filter((path) => path !== options?.keep);
      await removeObjects(organizationExportsBucket, paths, 'remove organization export objects');
    },
  };
}

export type FileStore = ReturnType<typeof createFileStore>;

export const clientObjectBuckets = [
  documentsBucket,
  clientFilesBucket,
  importsBucket,
  workAccidentStatementsBucket,
] as const;
export type ClientObjectBucket = (typeof clientObjectBuckets)[number];

// Storage answers a duplicate with HTTP 400 and the status 409 in its body.
function alreadyExists(error: { message?: string; status?: unknown; statusCode?: unknown }) {
  return (
    error.status === 409 ||
    error.statusCode === '409' ||
    error.statusCode === 409 ||
    /already exists/i.test(error.message ?? '')
  );
}

function fileError(
  context: string,
  error: { message?: string; status?: unknown; statusCode?: unknown } | null
) {
  const status = Number(error?.statusCode ?? error?.status);
  const failure = new ApiError(
    'service_unavailable',
    'The file storage is temporarily unavailable.'
  );
  failure.diagnosticCode =
    Number.isInteger(status) && status >= 400 && status <= 599
      ? `storage.${status}`
      : 'storage.unavailable';
  console.error(`Storage request failed (${context}): ${failure.diagnosticCode}`);
  return failure;
}
