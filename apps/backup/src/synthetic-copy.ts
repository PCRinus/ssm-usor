import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import {
  actingAsHeader,
  actingAsSelf,
  clientContract,
  clientContractHeader,
  clientFileResponseSchema,
  uploadClientFileQuerySchema,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import type { ReconcilerEnv } from './reconcile';
import { type StoredVersion, verifyStoredVersion } from './retention';
import { BackupIntegrityError, type BackupReader, objectKey, verifiedStream } from './storage';
import { fileObligationSchema, scopedSupabase } from './supabase';
import { micros, precedes } from './time';

const uuid = z.uuid().lowercase();
export const syntheticTenant = z.strictObject({
  synthetic: z.literal(true),
  organizationId: uuid,
  clientId: uuid,
  userId: uuid,
});

export type SyntheticTenant = z.infer<typeof syntheticTenant>;

const publication = z.strictObject({
  status: z.literal('published'),
  startedAt: z.iso.datetime({ precision: 3 }),
  scope: syntheticTenant,
  nonce: z.uuidv4().lowercase(),
  fileId: uuid,
  sizeBytes: z.int().positive(),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
});
type Publication = z.infer<typeof publication>;

const lifetime = 26 * 60 * 60_000;
const databaseClockSkew = 60_000;
const inUse = 60 * 60_000;
// Ten deletions between two polls can open a mass deletion incident.
const maxReleases = 5;

function matchesTarget(target: SyntheticTenant, scope: SyntheticTenant) {
  return (
    target.organizationId === scope.organizationId &&
    target.clientId === scope.clientId &&
    target.userId === scope.userId
  );
}

export interface SyntheticUploader {
  scope: SyntheticTenant;
  upload(path: string, init: RequestInit): Promise<Response>;
}

export interface SyntheticAccount extends SyntheticUploader {
  // Resolves when the file is already gone. Throws when it may still be live.
  release(file: { organizationId: string; clientId: string; fileId: string }): Promise<void>;
}

export interface DeliveryReceipt {
  status: 'verified' | 'failed';
  startedAt: string;
  checkedAt: string;
}

export function syntheticPdf(nonce: string) {
  let pdf = `%PDF-1.4\n% Synthetic backup check ${nonce}\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> >>',
  ];
  let xref = 'xref\n0 4\n0000000000 65535 f \n';
  for (const [index, object] of objects.entries()) {
    xref += `${String(pdf.length).padStart(10, '0')} 00000 n \n`;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  return new TextEncoder().encode(
    pdf + xref + `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`
  );
}

async function upload(target: SyntheticTenant, uploader: SyntheticUploader) {
  const scope = syntheticTenant.parse(target);
  if (!matchesTarget(scope, syntheticTenant.parse(uploader.scope))) return null;
  const { clientId, userId } = scope;

  const nonce = crypto.randomUUID();
  const fileName = `synthetic-backup-${nonce}.pdf`;
  const query = uploadClientFileQuerySchema.parse({ fileName });
  const body = syntheticPdf(nonce);
  const sizeBytes = body.byteLength;
  const digest = bytesToHex(sha256(body));
  const response = await uploader.upload(
    `/clients/${clientId}/files?${new URLSearchParams(query)}`,
    {
      method: 'POST',
      redirect: 'manual',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/octet-stream',
        [clientContractHeader]: clientContract('app'),
        [actingAsHeader]: actingAsSelf,
      },
      body,
    }
  );
  if (response.status !== 201 || response.redirected) {
    await response.body?.cancel();
    return null;
  }
  const { file } = clientFileResponseSchema.parse(await response.json());
  if (
    !uuid.safeParse(file.id).success ||
    file.uploadedBy?.id !== userId ||
    file.employee !== null ||
    file.importId !== null ||
    file.originalFileName !== fileName ||
    file.mimeType !== 'application/pdf' ||
    file.sha256 !== digest ||
    file.sizeBytes !== sizeBytes
  )
    return null;
  return { scope, nonce, fileId: file.id, sizeBytes, digest };
}

export async function publishSyntheticCopy(target: SyntheticTenant, uploader: SyntheticUploader) {
  const startedAt = new Date().toISOString();
  const file = await upload(target, uploader).catch(() => null);
  if (!file) return { status: 'failed', startedAt, checkedAt: new Date().toISOString() } as const;
  return { status: 'published', startedAt, ...file } as const satisfies Publication;
}

async function verify(
  env: ReconcilerEnv,
  reader: BackupReader,
  target: SyntheticTenant,
  evidence: Publication
) {
  const { scope, startedAt, fileId, nonce, digest, sizeBytes } = evidence;
  if (!matchesTarget(syntheticTenant.parse(target), scope)) return false;
  const body = syntheticPdf(nonce);
  if (body.byteLength !== sizeBytes || bytesToHex(sha256(body)) !== digest) return false;

  const { organizationId, clientId } = scope;
  const db = scopedSupabase(env, env.RECONCILER_TOKEN, 'file_backup_reconciler');
  const obligation = fileObligationSchema.parse(
    await db.rpc(
      'synthetic_file_obligation',
      {
        p_organization_id: organizationId,
        p_client_id: clientId,
        p_file_id: fileId,
        p_sha256: digest,
        p_size_bytes: sizeBytes,
      },
      AbortSignal.timeout(15_000)
    )
  );
  const { manifest, verifiedAt, retirement } = obligation;
  if (
    !verifiedAt ||
    retirement ||
    manifest.organizationId !== organizationId ||
    manifest.sourceId !== fileId ||
    manifest.bucket !== 'client-files' ||
    manifest.fileRole !== 'client-file' ||
    manifest.revision !== 1 ||
    manifest.path !== `${organizationId}/${clientId}/${fileId}.pdf` ||
    manifest.contentType !== 'application/pdf' ||
    manifest.sizeBytes !== sizeBytes ||
    manifest.sha256 !== digest ||
    precedes(
      manifest.committedAt,
      new Date(Date.parse(startedAt) - databaseClockSkew).toISOString()
    ) ||
    precedes(verifiedAt, manifest.committedAt) ||
    precedes(new Date(Date.now() + databaseClockSkew).toISOString(), verifiedAt)
  )
    return false;
  await verifyStoredVersion(reader, obligation);
  return true;
}

function current(startedAt: string, now: number) {
  const age = now - Date.parse(startedAt);
  return age >= 0 && age <= lifetime;
}

export async function verifySyntheticCopy(
  target: SyntheticTenant,
  input: unknown,
  env: ReconcilerEnv,
  reader: BackupReader
): Promise<DeliveryReceipt> {
  const evidence = publication.safeParse(input).data;
  const startedAt = evidence?.startedAt ?? new Date().toISOString();
  const verified =
    evidence &&
    current(startedAt, Date.now()) &&
    (await verify(env, reader, target, evidence).catch(() => false));
  const finished = new Date();
  const status = verified && current(startedAt, finished.getTime()) ? 'verified' : 'failed';
  return { status, startedAt, checkedAt: finished.toISOString() };
}

async function isSyntheticCopy(reader: BackupReader, { manifest }: StoredVersion) {
  const body = await reader.get(objectKey(manifest));
  if (!body) throw new BackupIntegrityError('Missing synthetic copy');
  const text = await new Response(verifiedStream(body, manifest)).text();
  const nonce = /^% Synthetic backup check ([0-9a-f-]{36})$/m.exec(text)?.[1];
  return nonce !== undefined && bytesToHex(sha256(syntheticPdf(nonce))) === manifest.sha256;
}

export async function releaseSyntheticCopies(
  target: SyntheticTenant,
  account: SyntheticAccount,
  reader: BackupReader,
  inventory: readonly (StoredVersion & { verifiedAt: string | null })[]
) {
  const scope = syntheticTenant.safeParse(target).data;
  const authenticated = syntheticTenant.safeParse(account.scope).data;
  if (!scope || !authenticated || !matchesTarget(scope, authenticated))
    return { released: 0, failures: 1 };
  const { organizationId, clientId } = scope;
  const sizeBytes = syntheticPdf(crypto.randomUUID()).byteLength;
  const copies = inventory
    .filter(
      ({ manifest, verifiedAt, retirement }) =>
        verifiedAt &&
        !retirement &&
        manifest.organizationId === organizationId &&
        manifest.fileRole === 'client-file' &&
        manifest.path === `${organizationId}/${clientId}/${manifest.sourceId}.pdf` &&
        manifest.sizeBytes === sizeBytes
    )
    .sort((a, b) => Number(micros(a.manifest.committedAt) - micros(b.manifest.committedAt)));
  // On a quiet project the newest copy may be the only live file for the next restore sample.
  copies.pop();

  const settled = new Date(Date.now() - inUse).toISOString();
  let released = 0;
  let failures = 0;
  for (const copy of copies) {
    if (released + failures === maxReleases || !precedes(copy.manifest.committedAt, settled)) break;
    try {
      if (!(await isSyntheticCopy(reader, copy))) continue;
    } catch {
      return { released, failures: failures + 1, unreadable: true };
    }
    try {
      await account.release({ organizationId, clientId, fileId: copy.manifest.sourceId });
      released++;
    } catch {
      failures++;
    }
  }
  return { released, failures };
}
