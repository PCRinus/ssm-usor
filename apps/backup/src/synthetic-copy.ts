import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import {
  actingAsHeader,
  actingAsSelf,
  clientContract,
  clientContractHeader,
  clientFileResponseSchema,
  type FileBackupManifest,
  uploadClientFileQuerySchema,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import { listFileBackups } from './recovery';
import { precedes, verifyStoredVersion } from './retention';
import { utc } from './supabase';

const uuid = z.uuid().lowercase();
const tenant = z.strictObject({
  synthetic: z.literal(true),
  organizationId: uuid,
  clientId: uuid,
  userId: uuid,
});

type SyntheticTenant = z.infer<typeof tenant>;
type Inventory = Parameters<typeof listFileBackups>[0];

export interface SyntheticUploader {
  scope: SyntheticTenant;
  upload(path: string, init: RequestInit): Promise<Response>;
}

export interface SyntheticCopyReceipt {
  status: 'verified' | 'failed';
  startedAt: string;
  checkedAt: string;
}

function syntheticPdf(nonce: string) {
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

async function publish(target: SyntheticTenant, uploader: SyntheticUploader) {
  const { organizationId, clientId, userId } = tenant.parse(target);
  const scope = tenant.parse(uploader.scope);
  if (
    scope.organizationId !== organizationId ||
    scope.clientId !== clientId ||
    scope.userId !== userId
  )
    return null;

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
  return { organizationId, clientId, fileId: file.id, sizeBytes, digest };
}

type Publication = NonNullable<Awaited<ReturnType<typeof publish>>>;

async function verify(reader: Inventory, publication: Publication, startedAt: string) {
  const { organizationId, clientId, fileId, sizeBytes, digest } = publication;
  let match: FileBackupManifest | undefined;
  for await (const entry of listFileBackups(reader, organizationId)) {
    if ('error' in entry) return null;
    const { manifest } = entry;
    if (manifest.sourceId !== fileId) continue;
    if (
      match ||
      manifest.organizationId !== organizationId ||
      manifest.bucket !== 'client-files' ||
      manifest.fileRole !== 'client-file' ||
      manifest.path !== `${organizationId}/${clientId}/${fileId}.pdf` ||
      manifest.contentType !== 'application/pdf' ||
      manifest.sizeBytes !== sizeBytes ||
      manifest.sha256 !== digest ||
      precedes(utc.parse(manifest.committedAt), startedAt) ||
      precedes(new Date().toISOString(), manifest.committedAt)
    )
      return null;
    match = manifest;
  }
  if (!match) return null;
  await verifyStoredVersion(reader, { manifest: match, retirement: null });
  return match.committedAt;
}

export async function publishSyntheticCopy(target: SyntheticTenant, uploader: SyntheticUploader) {
  const startedAt = new Date().toISOString();
  const publication = await publish(target, uploader).catch(() => null);
  return async (reader: Inventory): Promise<SyntheticCopyReceipt> => {
    const committedAt =
      publication && (await verify(reader, publication, startedAt).catch(() => null));
    const checkedAt = new Date().toISOString();
    const age = Date.parse(checkedAt) - Date.parse(startedAt);
    const status =
      committedAt && !precedes(checkedAt, committedAt) && age <= 26 * 60 * 60_000
        ? 'verified'
        : 'failed';
    return { status, startedAt, checkedAt };
  };
}
