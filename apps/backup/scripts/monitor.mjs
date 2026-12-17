import { lstat, open, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

import { z } from 'zod';

import { micros, parseBackupHealth } from '../src/health.ts';
import { deliveryReceipt, hasRecentHeartbeat, lossIssues, monitorBackups } from '../src/monitor.ts';
import { utc } from '../src/supabase.ts';

const repository = resolve(import.meta.dirname, '../../..');
const state = z.strictObject({
  baseline: z.unknown().transform(parseBackupHealth).refine(Boolean),
  completedAt: utc.nullable(),
  receipt: deliveryReceipt.nullable(),
  loss: z.array(z.enum(lossIssues)).max(lossIssues.length),
});

function privateToOperator(stat) {
  return stat.uid === process.getuid() && (stat.mode & 0o077) === 0;
}

async function statePath(directory) {
  const stat = await lstat(directory);
  const path = await realpath(directory);
  if (
    !stat.isDirectory() ||
    !privateToOperator(stat) ||
    path === repository ||
    path.startsWith(repository + sep)
  )
    throw new Error('Invalid monitor directory');
  return join(path, 'monitor.json');
}

async function syncDirectory(directory) {
  const handle = await open(directory, 'r');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function readState(path) {
  const stat = await lstat(path);
  if (!stat.isFile() || !privateToOperator(stat) || stat.nlink !== 1 || stat.size > 8192)
    throw new Error('Invalid monitor file');
  const previous = state.parse(JSON.parse(await readFile(path, 'utf8')));
  const { baseline, completedAt, receipt, loss } = previous;
  if (
    (!completedAt && loss.length) ||
    new Set(loss).size !== loss.length ||
    lossIssues.some((code) => receipt?.issues.includes(code) && !loss.includes(code)) ||
    (receipt && (!completedAt || micros(receipt.sentAt) > micros(completedAt))) ||
    (completedAt && micros(baseline.observedAt) > micros(completedAt) + 5_000_000n)
  )
    throw new Error('Inconsistent monitor state');
  return previous;
}

export async function bootstrapBackupMonitor(
  directory,
  observation,
  asOf = new Date().toISOString()
) {
  try {
    const baseline = parseBackupHealth(observation);
    if (!baseline) throw new Error();
    const age = micros(utc.parse(asOf)) - micros(baseline.observedAt);
    if (age < 0n || age > 300_000_000n) throw new Error();
    await writeFile(
      await statePath(directory),
      JSON.stringify({ baseline, completedAt: null, receipt: null, loss: [] }),
      {
        flag: 'wx',
        mode: 0o600,
        flush: true,
      }
    );
    await syncDirectory(directory);
  } catch {
    throw new Error('Backup monitor initialization failed');
  }
}

/**
 * @param {string} directory
 * @param {Omit<import('../src/monitor.ts').BackupMonitor, 'readBaseline' | 'readHeartbeat' | 'readLastDelivery'>} source
 */
export async function runBackupMonitor(directory, source) {
  try {
    const path = await statePath(directory);
    const lock = path + '.lock';
    const file = await open(lock, 'wx', 0o600);
    let started = false;
    try {
      const previous = await readState(path);
      const startedAt = utc.parse(source.now());
      if (micros(startedAt) <= micros(previous.completedAt ?? previous.baseline.observedAt))
        throw new Error('Clock did not advance');

      started = true;
      const result = await monitorBackups(
        {
          ledger: source.ledger,
          archives: source.archives,
          webhook: source.webhook,
          now: () => source.now(),
          readReconciliation: () => source.readReconciliation(),
          readVerifiedCutoff: () => source.readVerifiedCutoff(),
          readSyntheticCopy: () => source.readSyntheticCopy(),
          readRestoreSample: () => source.readRestoreSample(),
          readBaseline: async () => previous.baseline,
          readHeartbeat: async () => previous.completedAt,
          readLastDelivery: async () => previous.receipt,
        },
        { startedAt, loss: previous.loss }
      );
      const completedAt = utc.parse(source.now());
      if (micros(completedAt) < micros(result.checkedAt)) throw new Error('Clock moved back');
      await file.writeFile(
        JSON.stringify({
          baseline: result.nextBaseline ?? previous.baseline,
          loss: lossIssues.filter((code) => result.issues.includes(code)),
          receipt: result.receipt ?? previous.receipt,
          completedAt,
        })
      );
      await file.sync();
      await rename(lock, path);
      await syncDirectory(directory);
      return result;
    } finally {
      await file.close();
      // Once a post is possible, an interrupted commit needs operator inspection before retry.
      if (!started) await unlink(lock);
    }
  } catch {
    throw new Error('Backup monitor run failed');
  }
}

export async function checkBackupHeartbeat(directory, asOf = new Date().toISOString()) {
  try {
    const { completedAt } = await readState(await statePath(directory));
    return hasRecentHeartbeat(completedAt, micros(utc.parse(asOf))) ? 'live' : 'missing';
  } catch {
    return 'missing';
  }
}

if (import.meta.main) {
  const status = await checkBackupHeartbeat(process.argv[2]);
  console.log(status);
  process.exitCode = status === 'live' ? 0 : 1;
}
