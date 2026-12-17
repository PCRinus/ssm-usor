import {
  type FileBackupManifest,
  type FileBackupRetirement,
  fileBackupRetirementSchema,
} from '@ssm-usor/contracts';

import type { BackupStore } from './copy';
import { recoverFileBackup } from './recovery';
import {
  BackupIntegrityError,
  type BackupReader,
  encodeMetadata,
  readRetirement,
  retirementKey,
} from './storage';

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

interface RetentionScan {
  coverage: 'verified' | 'incomplete' | 'failed';
  abnormalLoss: boolean;
  versions: Iterable<StoredVersion>;
}

function timestamp(iso: string) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) throw new BackupIntegrityError('Invalid timestamp');
  // PostgreSQL timestamps can include microseconds that Date.parse truncates.
  const fraction = /\.\d{3}(\d*[1-9])/.exec(iso)?.[1] ?? '';
  return { ms, fraction };
}

export function precedes(first: string, second: string) {
  const a = timestamp(first);
  const b = timestamp(second);
  return a.ms < b.ms || (a.ms === b.ms && a.fraction < b.fraction);
}

export async function verifyStoredVersion(store: BackupReader, expected: StoredVersion) {
  const manifest = await recoverFileBackup(store, expected.manifest, new WritableStream());
  const stored = await readRetirement(store, manifest);
  if (expected.retirement === null) {
    if (stored) throw new BackupIntegrityError('Unexpected retirement');
    return { manifest, retirement: null };
  }
  const retirement = verifyRetirement(stored, expected.retirement);
  if (precedes(retirement.retiredAt, manifest.committedAt))
    throw new BackupIntegrityError('Invalid retirement time');
  return { manifest, retirement };
}

export async function dryRunRetention(store: BackupReader, scan: RetentionScan, asOf: Date) {
  const candidates: FileBackupRetirement[] = [];
  if (scan.coverage !== 'verified' || scan.abnormalLoss !== false) return candidates;

  const now = asOf.getTime();
  if (!Number.isFinite(now)) throw new RangeError('Invalid preview date');
  for (const expected of scan.versions) {
    const { manifest, retirement } = await verifyStoredVersion(store, expected);
    if (!retirement) continue;
    const retired = timestamp(retirement.retiredAt);
    const draft = manifest.fileRole === 'draft-word' || manifest.fileRole === 'draft-pdf';
    const days = draft && retirement.reason === 'replaced' ? 7 : 30;
    const deadline = retired.ms + days * 86_400_000 + (retired.fraction ? 1 : 0);
    if (now >= deadline) candidates.push(retirement);
  }
  return candidates;
}
