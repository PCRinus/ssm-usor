import {
  type FileBackupManifest,
  type FileBackupRetirement,
  fileBackupRetirementSchema,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import type { BackupStore } from './copy';
import type { reconcileSnapshot } from './reconcile';
import { recoverFileBackup } from './recovery';
import {
  BackupIntegrityError,
  type BackupReader,
  encodeMetadata,
  manifestKey,
  objectKey,
  readRetirement,
  retirementKey,
} from './storage';
import { fileObligationSchema, utc } from './supabase';

function verifyRetirement(stored: FileBackupRetirement | null, expected: FileBackupRetirement) {
  if (!stored) throw new BackupIntegrityError('Missing retirement');
  if (encodeMetadata(stored) !== encodeMetadata(expected))
    throw new BackupIntegrityError('Retirement mismatch');
  return stored;
}

export async function writeRetirement(store: BackupStore, event: FileBackupRetirement) {
  const retirement = fileBackupRetirementSchema.parse(event);
  const json = new Blob([encodeMetadata(retirement)]);
  await store.createIfAbsent(retirementKey(retirement), json.stream(), json.size);
  verifyRetirement(await readRetirement(store, retirement), retirement);
}

export interface StoredVersion {
  manifest: FileBackupManifest;
  retirement: FileBackupRetirement | null;
}

function timestamp(iso: string) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) throw new BackupIntegrityError('Invalid timestamp');
  // PostgreSQL timestamps can include microseconds that Date.parse truncates.
  const fraction = /\.\d{3}(\d*[1-9])/.exec(iso)?.[1] ?? '';
  return { ms, fraction };
}

export function precedes(first: string, second: string, daysAfterSecond = 0) {
  const a = timestamp(first);
  const b = timestamp(second);
  b.ms += daysAfterSecond * 86_400_000;
  return a.ms < b.ms || (a.ms === b.ms && a.fraction < b.fraction);
}

export async function verifyStoredVersion(
  store: BackupReader,
  expected: StoredVersion,
  snapshotCutoff?: string
) {
  const manifest = await recoverFileBackup(store, expected.manifest, new WritableStream());
  const stored = await readRetirement(store, manifest);
  if (expected.retirement) verifyRetirement(stored, expected.retirement);
  else if (stored && !snapshotCutoff) throw new BackupIntegrityError('Unexpected retirement');
  if (
    stored &&
    (precedes(stored.retiredAt, manifest.committedAt) ||
      (snapshotCutoff && precedes(stored.retiredAt, snapshotCutoff)))
  )
    throw new BackupIntegrityError('Invalid retirement time');
  return { manifest, retirement: stored };
}

const uuid = z.uuid().lowercase();
const count = z.int().nonnegative();
const inventory = z.strictObject({
  snapshotId: uuid,
  cutoff: utc,
  snapshotVersionIds: z.array(uuid.nullable()),
  versionCount: count,
  retirementCount: count,
  versions: z.array(fileObligationSchema),
  abnormalLoss: z.boolean(),
});

const page = z.strictObject({
  keys: z.array(z.string()).max(1000),
  next: z.string().min(1).nullable(),
});

export interface RetentionReader extends BackupReader {
  listPage(prefix: 'files/', cursor: string | null): Promise<z.input<typeof page>>;
}

export type RetentionInventory = z.input<typeof inventory>;
type ReconciliationReport = Awaited<ReturnType<typeof reconcileSnapshot>>;

export function checkVerifiedObligations(
  versions: RetentionInventory['versions'],
  asOf: string,
  cutoff: string
) {
  const ids = new Set<string>();
  const identities = new Set<string>();
  const livePaths = new Set<string>();
  for (const { manifest, retirement, verifiedAt } of versions) {
    const { organizationId, versionId, fileRole, sourceId, revision, committedAt } = manifest;
    const identity = JSON.stringify([organizationId, fileRole, sourceId, revision]);
    if (
      !uuid.safeParse(versionId).success ||
      !uuid.safeParse(organizationId).success ||
      (fileRole !== 'invoice' && !uuid.safeParse(sourceId).success) ||
      ids.has(versionId) ||
      identities.has(identity) ||
      !verifiedAt ||
      precedes(verifiedAt, committedAt) ||
      precedes(asOf, verifiedAt)
    )
      throw new BackupIntegrityError('Invalid obligation');
    ids.add(versionId);
    identities.add(identity);
    if (retirement) {
      if (
        retirement.organizationId !== organizationId ||
        retirement.versionId !== versionId ||
        precedes(retirement.retiredAt, committedAt)
      )
        throw new BackupIntegrityError('Invalid retirement');
    }
    if (!retirement || !precedes(retirement.retiredAt, cutoff)) {
      const path = JSON.stringify([manifest.bucket, manifest.path]);
      if (livePaths.has(path)) throw new BackupIntegrityError('Duplicate live path');
      livePaths.add(path);
    }
  }
}

function expectedKeys(scan: RetentionInventory, report: ReconciliationReport, asOf: string) {
  const { snapshotId, cutoff, snapshotVersionIds, versions, versionCount, retirementCount } = scan;
  const snapshotIds = snapshotVersionIds.filter((id) => id !== null);
  const live = new Set(snapshotIds);
  if (
    scan.abnormalLoss ||
    report.status !== 'verified' ||
    report.snapshotId !== snapshotId ||
    report.verifiedCutoff !== cutoff ||
    report.errors !== 0 ||
    !Array.isArray(report.gapPositions) ||
    report.gapPositions.length ||
    report.itemCount !== snapshotVersionIds.length ||
    (report.itemCount > 0 && live.size === 0) ||
    report.verifiedVersions !== live.size ||
    live.size !== snapshotIds.length ||
    versionCount !== versions.length ||
    versionCount !== live.size + retirementCount ||
    precedes(asOf, cutoff)
  )
    throw new BackupIntegrityError('Incomplete reconciliation');

  const keys = new Set<string>();
  checkVerifiedObligations(versions, asOf, cutoff);
  for (const { manifest, retirement } of versions) {
    keys.add(objectKey(manifest));
    keys.add(manifestKey(manifest));
    if (retirement) {
      if (!precedes(retirement.retiredAt, cutoff))
        throw new BackupIntegrityError('Unreconciled retirement');
      keys.add(retirementKey(manifest));
    } else {
      if (!live.delete(manifest.versionId)) throw new BackupIntegrityError('Unreconciled version');
    }
  }
  if (live.size) throw new BackupIntegrityError('Missing live version');
  return keys;
}

async function checkListing(store: RetentionReader, expected: Set<string>) {
  const remaining = new Set(expected);
  const cursors = new Set<string>();
  let cursor: string | null = null;
  do {
    const { keys, next } = page.parse(await store.listPage('files/', cursor));
    if (!keys.length && next !== null) throw new BackupIntegrityError('Empty inventory page');
    for (const key of keys)
      if (!remaining.delete(key)) throw new BackupIntegrityError('Unexpected backup key');
    if (next !== null) {
      if (cursors.has(next)) throw new BackupIntegrityError('Invalid inventory cursor');
      cursors.add(next);
    }
    cursor = next;
  } while (cursor !== null);
  if (remaining.size) throw new BackupIntegrityError('Incomplete inventory');
}

export async function dryRunRetention(
  store: RetentionReader,
  report: ReconciliationReport,
  input: RetentionInventory,
  asOf: string
) {
  try {
    const scan = inventory.parse(input);
    const keys = expectedKeys(scan, report, utc.parse(asOf));
    await checkListing(store, keys);
    const candidates: FileBackupRetirement[] = [];
    for (const expected of scan.versions) {
      const { manifest, retirement } = await verifyStoredVersion(store, expected);
      if (!retirement) continue;
      const draft = manifest.fileRole === 'draft-word' || manifest.fileRole === 'draft-pdf';
      const days = draft && retirement.reason === 'replaced' ? 7 : 30;
      if (!precedes(asOf, retirement.retiredAt, days)) candidates.push(retirement);
    }
    await checkListing(store, keys);
    return { status: 'verified', candidates } as const;
  } catch {
    return { status: 'suspended' } as const;
  }
}
