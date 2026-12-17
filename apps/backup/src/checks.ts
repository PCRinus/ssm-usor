import type { SnapshotObligation } from './coverage';
import { readExportHealth } from './export-health';
import type { BackupMonitor } from './monitor';
import { readRestoreInventory, type ReconcilerEnv, reconcileSnapshot } from './reconcile';
import { verifyRestoreSample } from './restore-sample';
import { verifyStoredVersion } from './retention';
import type { BackupReader } from './storage';
import {
  type DeliveryReceipt,
  publishSyntheticCopy,
  releaseSyntheticCopies,
  type SyntheticAccount,
  type SyntheticTenant,
  syntheticTenant,
  verifySyntheticCopy,
} from './synthetic-copy';
import { micros, precedes, utc } from './time';

const day = 86_400_000;
// A nightly run can start slightly earlier than the previous capture or sample.
const restoreInterval = 6.5 * day;
const fullInterval = 29.5 * day;
const pollInterval = 30_000;
// Covers a lost queue message and the five-minute dispatch that replaces it.
const maxPolls = 40;

type CheckResults = Parameters<BackupMonitor['record']>[0];

export interface VerificationDeps {
  env: ReconcilerEnv;
  reader: BackupReader;
  archives: Parameters<typeof readExportHealth>[0];
  monitor: { record(results: CheckResults): Promise<void> };
  synthetic: { target: SyntheticTenant; account: SyntheticAccount };
}

export type VerificationRun =
  | { mode: 'smoke' }
  | {
      mode: 'nightly';
      snapshotId: string;
      previousVerifiedCutoff?: string | null;
      fullVerifiedAt?: string | null;
      restoreVerifiedAt?: string | null;
    };

function pastTime(value: string | null | undefined) {
  const at = utc.safeParse(value).data;
  return at && !precedes(new Date().toISOString(), at) ? at : null;
}

async function verifyRecentDelivery(
  reader: BackupReader,
  inventory: readonly SnapshotObligation[],
  cutoff: string,
  syntheticOrganizationId: string
): Promise<DeliveryReceipt | null> {
  // Leave 24 hours until the next run and one hour of margin on the monitor's 26-hour limit.
  const now = new Date().toISOString();
  const earliest = new Date(Date.parse(now) - 3_600_000).toISOString();
  const recent = inventory
    .filter(
      ({ manifest, verifiedAt, retirement }) =>
        !retirement &&
        verifiedAt &&
        manifest.organizationId !== syntheticOrganizationId &&
        !precedes(manifest.committedAt, earliest) &&
        !precedes(verifiedAt, manifest.committedAt) &&
        !precedes(now, verifiedAt)
    )
    .sort((a, b) => Number(micros(b.manifest.committedAt) - micros(a.manifest.committedAt)));
  for (const version of recent) {
    const startedAt = version.manifest.committedAt;
    try {
      const { retirement } = await verifyStoredVersion(reader, version, cutoff);
      if (!retirement)
        return { status: 'verified', startedAt, checkedAt: new Date().toISOString() };
    } catch {
      return { status: 'failed', startedAt, checkedAt: new Date().toISOString() };
    }
  }
  return null;
}

async function checkSyntheticCopy({ env, reader, synthetic }: VerificationDeps) {
  const { target, account } = synthetic;
  const published = await publishSyntheticCopy(target, account);
  if (published.status === 'failed') return published;
  for (let poll = 0; ; poll++) {
    const receipt = await verifySyntheticCopy(target, published, env, reader);
    if (receipt.status === 'verified' || poll === maxPolls) return receipt;
    await new Promise((resolve) => setTimeout(resolve, pollInterval));
  }
}

export async function runVerification(deps: VerificationDeps, run: VerificationRun) {
  const { env, reader, archives, monitor, synthetic } = deps;
  const results: CheckResults = {};
  let unsubmitted: CheckResults = {};
  async function submit(result: CheckResults) {
    Object.assign(results, result);
    try {
      await monitor.record(result);
    } catch {
      Object.assign(unsubmitted, result);
    }
  }
  async function finish(passed: boolean) {
    if (Object.keys(unsubmitted).length)
      try {
        await monitor.record(unsubmitted);
        unsubmitted = {};
      } catch {
        // The caller gets the results back to submit again.
      }
    return passed && !Object.keys(unsubmitted).length ? 'verified' : 'failed';
  }

  if (run.mode === 'smoke') {
    const delivery = await checkSyntheticCopy(deps);
    await submit({ delivery });
    const status = await finish(delivery.status === 'verified');
    return { status, results, copySource: 'synthetic' as const, unsubmitted };
  }

  const exports = await readExportHealth(archives, new Date().toISOString());
  await submit({ exports });

  const previousCutoff = pastTime(run.previousVerifiedCutoff);
  const fullVerifiedAt = pastTime(run.fullVerifiedAt);
  const scanMode =
    previousCutoff && fullVerifiedAt && Date.now() - Date.parse(fullVerifiedAt) < fullInterval
      ? 'nightly'
      : 'full';
  const reconciliation =
    scanMode === 'nightly'
      ? await reconcileSnapshot(env, run.snapshotId, reader, 'nightly', previousCutoff)
      : await reconcileSnapshot(env, run.snapshotId, reader, 'full');
  await submit({ reconciliation });

  const next = {
    previousVerifiedCutoff: previousCutoff,
    fullVerifiedAt,
    restoreVerifiedAt: pastTime(run.restoreVerifiedAt),
  };
  let inventory: SnapshotObligation[] | null = null;
  let delivery: DeliveryReceipt | undefined;
  let copySource: 'publication' | 'synthetic' | null = null;
  let restoreSample: CheckResults['restoreSample'];
  const cutoff = reconciliation.verifiedCutoff;
  if (cutoff) {
    if (!previousCutoff || precedes(previousCutoff, cutoff)) next.previousVerifiedCutoff = cutoff;
    if (scanMode === 'full' && (!fullVerifiedAt || precedes(fullVerifiedAt, cutoff)))
      next.fullVerifiedAt = cutoff;
    inventory = await readRestoreInventory(env, reconciliation).catch(() => null);
    const versions = inventory ?? [];
    const last = next.restoreVerifiedAt;
    if (!inventory || !last || Date.now() - Date.parse(last) >= restoreInterval)
      restoreSample = await verifyRestoreSample(reader, reconciliation, versions);

    const target = syntheticTenant.safeParse(synthetic.target).data;
    const recent =
      target && (await verifyRecentDelivery(reader, versions, cutoff, target.organizationId));
    if (recent?.status === 'verified') {
      delivery = recent;
      copySource = 'publication';
    } else if (recent && restoreSample?.status !== 'failed') {
      // A synthetic copy can still pass, so report the unreadable file as a failed restore.
      restoreSample = { status: 'failed', checkedAt: recent.checkedAt, checked: 1, failures: 1 };
    }
  }

  // The upload can take twenty minutes. Report known damage before waiting for it.
  if (restoreSample?.status === 'failed') await submit({ restoreSample });

  // With recording off an upload gets no ledger entry, so it could never be verified or released.
  if (!delivery && reconciliation.status !== 'disabled') {
    delivery = await checkSyntheticCopy(deps);
    copySource = 'synthetic';
  }
  if (delivery) await submit({ delivery });
  const verified =
    reconciliation.status === 'verified' &&
    restoreSample?.status !== 'failed' &&
    delivery?.status === 'verified';
  const cleanup =
    verified && inventory
      ? await releaseSyntheticCopies(synthetic.target, synthetic.account, reader, inventory)
      : { released: 0, failures: 0 };

  if ('unreadable' in cleanup && cleanup.unreadable)
    restoreSample = {
      status: 'failed',
      checkedAt: new Date().toISOString(),
      checked: 1,
      failures: 1,
    };
  if (restoreSample) {
    next.restoreVerifiedAt = restoreSample.status === 'verified' ? restoreSample.checkedAt : null;
    if (restoreSample.status === 'failed') {
      next.previousVerifiedCutoff = null;
      next.fullVerifiedAt = null;
    }
    if (!results.restoreSample) await submit({ restoreSample });
  }
  const status = await finish(verified && exports.status === 'healthy' && cleanup.failures === 0);
  return { status, results, scanMode, copySource, cleanup, unsubmitted, next };
}
