import { z } from 'zod';

import { supabaseConfigOf, timedFetch } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';

const secretKeySchema = z.string().startsWith('sb_secret_').min(16);
const tusVersion = '1.0.0';
const tusTimeoutMs = 60_000;

export const organizationExportsBucket = 'organization-exports';

function secretKeyOf(env: ApiEnv['Bindings']): string {
  const parsed = secretKeySchema.safeParse(env.SUPABASE_SECRET_KEY);
  if (!parsed.success) throw new ApiError('service_unavailable');
  return parsed.data;
}

function toBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function encodeUploadMetadata(entries: Record<string, string>): string {
  return Object.entries(entries)
    .map(([key, value]) => `${key} ${toBase64Utf8(value)}`)
    .join(',');
}

// Supabase Storage's key validator rejects non-ASCII characters (including Romanian diacritics),
// whereas the download route supplies the real UTF-8 archive name in Content-Disposition.
export function storageObjectKeyFromFileName(fileName: string): string {
  const ascii = fileName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_!.*'() &$=@;:+,?-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return ascii || 'archive.zip';
}

// Never send the secret key to an origin outside this project's Supabase host.
function assertAllowedStorageUrl(candidate: URL, supabaseUrl: URL): void {
  if (candidate.origin === supabaseUrl.origin) return;
  if (
    supabaseUrl.hostname.endsWith('.supabase.co') &&
    candidate.protocol === supabaseUrl.protocol &&
    candidate.port === supabaseUrl.port
  ) {
    const projectRef = supabaseUrl.hostname.slice(0, -'.supabase.co'.length);
    if (projectRef.length > 0 && candidate.hostname === `${projectRef}.storage.supabase.co`) {
      return;
    }
  }
  throw new Error('Resumable upload URL does not belong to the configured Supabase project');
}

function parseNonNegativeOffset(header: string | null, context: string): number {
  if (!header || !/^\d+$/.test(header.trim())) {
    throw new Error(`Missing or invalid Upload-Offset header (${context})`);
  }
  const offset = Number(header.trim());
  if (!Number.isSafeInteger(offset) || offset < 0) {
    throw new Error(`Upload-Offset out of range (${context})`);
  }
  return offset;
}

export type CreateResumableUploadInput = {
  env: ApiEnv['Bindings'];
  bucket?: string;
  objectName: string;
  totalLength: number;
  contentType?: string;
  cacheControl?: string;
  upsert?: boolean;
};

export async function createResumableUpload({
  env,
  bucket = organizationExportsBucket,
  objectName,
  totalLength,
  contentType = 'application/zip',
  cacheControl = '3600',
  upsert = false,
}: CreateResumableUploadInput): Promise<{ uploadUrl: string }> {
  const supabaseUrl = new URL(supabaseConfigOf(env).SUPABASE_URL);
  const secretKey = secretKeyOf(env);
  const endpoint = new URL('/storage/v1/upload/resumable', supabaseUrl);

  const response = await timedFetch(tusTimeoutMs)(endpoint.href, {
    method: 'POST',
    redirect: 'error',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      apikey: secretKey,
      'Tus-Resumable': tusVersion,
      'Upload-Length': String(totalLength),
      'Upload-Metadata': encodeUploadMetadata({
        bucketName: bucket,
        objectName,
        contentType,
        cacheControl,
      }),
      'x-upsert': upsert ? 'true' : 'false',
    },
  });

  if (!response.ok) {
    throw new Error(`TUS create failed with status ${response.status}`);
  }

  const location = response.headers.get('Location');
  if (!location) {
    throw new Error('TUS create response missing Location header');
  }

  const resolved = new URL(location, endpoint);
  assertAllowedStorageUrl(resolved, supabaseUrl);
  return { uploadUrl: resolved.href };
}

export type ResumableOffsetResult = { status: 'ok'; offset: number } | { status: 'missing' };

export async function getResumableUploadOffset(
  env: ApiEnv['Bindings'],
  uploadUrl: string
): Promise<ResumableOffsetResult> {
  const supabaseUrl = new URL(supabaseConfigOf(env).SUPABASE_URL);
  const secretKey = secretKeyOf(env);
  const target = new URL(uploadUrl);
  assertAllowedStorageUrl(target, supabaseUrl);

  const response = await timedFetch(tusTimeoutMs)(target.href, {
    method: 'HEAD',
    redirect: 'error',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      apikey: secretKey,
      'Tus-Resumable': tusVersion,
    },
  });

  if (response.status === 404 || response.status === 410) {
    return { status: 'missing' };
  }
  if (!response.ok) {
    throw new Error(`TUS HEAD failed with status ${response.status}`);
  }

  return {
    status: 'ok',
    offset: parseNonNegativeOffset(response.headers.get('Upload-Offset'), 'HEAD'),
  };
}

export type PatchResumableChunkResult = { status: 'ok'; offset: number } | { status: 'conflict' };

export async function patchResumableUploadChunk(
  env: ApiEnv['Bindings'],
  uploadUrl: string,
  offset: number,
  bytes: Uint8Array
): Promise<PatchResumableChunkResult> {
  const supabaseUrl = new URL(supabaseConfigOf(env).SUPABASE_URL);
  const secretKey = secretKeyOf(env);
  const target = new URL(uploadUrl);
  assertAllowedStorageUrl(target, supabaseUrl);

  const response = await timedFetch(tusTimeoutMs)(target.href, {
    method: 'PATCH',
    redirect: 'error',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      apikey: secretKey,
      'Tus-Resumable': tusVersion,
      'Upload-Offset': String(offset),
      'Content-Type': 'application/offset+octet-stream',
    },
    body: new Uint8Array(bytes),
  });

  if (response.status === 409) {
    return { status: 'conflict' };
  }
  if (!response.ok) {
    throw new Error(`TUS PATCH failed with status ${response.status}`);
  }

  const nextOffset = parseNonNegativeOffset(response.headers.get('Upload-Offset'), 'PATCH');
  if (nextOffset !== offset + bytes.byteLength) {
    throw new Error(
      `TUS PATCH returned unexpected Upload-Offset ${nextOffset}, expected ${offset + bytes.byteLength}`
    );
  }
  return { status: 'ok', offset: nextOffset };
}
