import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';

import { z } from 'zod';

import { dryRunRetention } from '../src/retention.ts';
import { fileObligationSchema, utc } from '../src/supabase.ts';

const uuid = z.uuid().lowercase();
const count = z.int().nonnegative();
const verifiedReport = z.strictObject({
  status: z.literal('verified'),
  snapshotId: uuid,
  verifiedCutoff: utc,
  itemCount: count,
  verifiedVersions: count,
  errors: z.literal(0),
  gapPositions: z.tuple([]),
});
const header = z.strictObject({
  kind: z.literal('header'),
  snapshotId: uuid,
  cutoff: utc,
  itemCount: count,
  versionCount: z.int().positive(),
  retirementCount: count,
});
const position = z.strictObject({
  kind: z.literal('position'),
  position: z.int().positive(),
  versionId: uuid.nullable(),
});
const version = z.strictObject({
  kind: z.literal('version'),
  obligation: fileObligationSchema.extend({ verifiedAt: utc }),
});
const inventoryReader = z.strictObject({ get: z.function(), listPage: z.function() });

/** @param {AsyncIterable<Uint8Array>} stdout */
async function* entries(stdout) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let pending = '';
  for await (const chunk of stdout) {
    const lines = (pending + decoder.decode(chunk, { stream: true })).split('\n');
    if (lines.some((line) => line.length > 128 * 1024)) throw new Error('Oversized inventory row');
    pending = lines.pop() ?? '';
    for (const line of lines) yield JSON.parse(line);
  }
  if (pending + decoder.decode()) throw new Error('Unterminated inventory row');
}

/**
 * @param {AsyncIterable<Uint8Array>} stdout
 * @param {z.infer<typeof verifiedReport>} report
 */
async function inventory(stdout, report) {
  let totals;
  const snapshotVersionIds = [];
  const versions = [];
  let retired = 0;
  for await (const entry of entries(stdout)) {
    if (!totals) {
      totals = header.parse(entry);
      if (
        totals.snapshotId !== report.snapshotId ||
        totals.cutoff !== report.verifiedCutoff ||
        totals.itemCount !== report.itemCount ||
        totals.versionCount - totals.retirementCount !== report.verifiedVersions
      )
        throw new Error('Wrong inventory scope');
    } else if (snapshotVersionIds.length < totals.itemCount) {
      const row = position.parse(entry);
      if (row.position !== snapshotVersionIds.length + 1) throw new Error('Unexpected position');
      snapshotVersionIds.push(row.versionId);
    } else {
      const { obligation } = version.parse(entry);
      if (
        versions.length >= totals.versionCount ||
        obligation.manifest.versionId <= (versions.at(-1)?.manifest.versionId ?? '')
      )
        throw new Error('Unexpected version');
      versions.push(obligation);
      if (obligation.retirement) retired++;
    }
  }
  if (
    !totals ||
    snapshotVersionIds.length !== totals.itemCount ||
    versions.length !== totals.versionCount ||
    retired !== totals.retirementCount
  )
    throw new Error('Incomplete inventory');
  const { snapshotId, cutoff, versionCount, retirementCount } = totals;
  return { snapshotId, cutoff, versionCount, retirementCount, snapshotVersionIds, versions };
}

const connection = z.object({
  PATH: z.string().min(1),
  PGHOST: z.string().regex(/^[A-Za-z0-9.:-]+$/),
  PGPORT: z.string().regex(/^\d+$/).optional(),
  PGDATABASE: z.string().min(1),
  PGUSER: z.string().min(1),
  PGPASSFILE: z.string().min(1),
  PGSSLROOTCERT: z.string().min(1),
});

/**
 * @param {import('../src/retention.ts').RetentionReader} reader
 * @param {Parameters<typeof dryRunRetention>[1]} report
 * @param {boolean} abnormalLoss
 * @param {string} asOf
 */
export async function previewRetention(reader, report, abnormalLoss, asOf) {
  let child;
  try {
    const verified = verifiedReport.parse(report);
    utc.parse(asOf);
    if (abnormalLoss !== false) return { status: 'suspended' };
    inventoryReader.parse(reader);

    child = spawn('psql', ['-XqAt', '-w', '-v', 'ON_ERROR_STOP=1'], {
      env: {
        ...connection.parse(process.env),
        PGSSLMODE: 'verify-full',
        PGGSSENCMODE: 'disable',
        PGCLIENTENCODING: 'UTF8',
        PGOPTIONS: '-c default_transaction_read_only=on -c role=file_backup_inventory_reader',
      },
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 300_000,
      killSignal: 'SIGKILL',
    });
    const closed = once(child, 'close');
    const sent = finished(child.stdin);
    child.stdin.end(
      `select entry from private.file_backup_retention_inventory('${verified.snapshotId}'::uuid) order by position;\n`
    );
    const [scan, [code, signal]] = await Promise.all([
      inventory(child.stdout, verified),
      closed,
      sent,
    ]);
    if (code !== 0 || signal !== null || child.killed) return { status: 'suspended' };
    return await dryRunRetention(reader, verified, { ...scan, abnormalLoss }, asOf);
  } catch {
    child?.kill('SIGKILL');
    return { status: 'suspended' };
  }
}
