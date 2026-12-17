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
  verifySyntheticCopy,
} from './synthetic-copy';
import { micros, precedes, utc } from './time';

const day = 86_400_000;
// A nightly run that starts a little earlier than last week's must still find the sample due.
const restoreInterval = 6.5 * day;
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
  // The monitor orders and expires receipts by start time, so the commit time cannot stand in.
  const startedAt = new Date().toISOString();
  const dayAgo = new Date(Date.parse(startedAt) - day).toISOString();
  const recent = inventory
    .filter(
      ({ manifest, verifiedAt, retirement }) =>
        !retirement &&
        verifiedAt &&
        manifest.organizationId !== syntheticOrganizationId &&
        !precedes(manifest.committedAt, dayAgo) &&
        !precedes(verifiedAt, manifest.committedAt) &&
        !precedes(startedAt, verifiedAt)
    )
    .sort((a, b) => Number(micros(b.manifest.committedAt) - micros(a.manifest.committedAt)));
  const finish = (status: DeliveryReceipt['status']) => ({
    status,
    startedAt,
    checkedAt: new Date().toISOString(),
  });
  for (const version of recent) {
    try {
      const { retirement } = await verifyStoredVersion(reader, version, cutoff);
      if (!retirement) return finish('verified');
    } catch {
      return finish('failed');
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
  const reconciliation = previousCutoff
    ? await reconcileSnapshot(env, run.snapshotId, reader, 'nightly', previousCutoff)
    : await reconcileSnapshot(env, run.snapshotId, reader, 'full');
  await submit({ reconciliation });

  const next = {
    previousVerifiedCutoff: previousCutoff,
    restoreVerifiedAt: pastTime(run.restoreVerifiedAt),
  };
  let inventory: SnapshotObligation[] | null = null;
  let delivery: DeliveryReceipt | undefined;
  let copySource: 'publication' | 'synthetic' | null = null;
  const cutoff = reconciliation.verifiedCutoff;
  if (cutoff) {
    if (!previousCutoff || precedes(previousCutoff, cutoff)) next.previousVerifiedCutoff = cutoff;
    inventory = await readRestoreInventory(env, reconciliation).catch(() => null);
    const versions = inventory ?? [];
    const last = next.restoreVerifiedAt;
    let restoreSample: CheckResults['restoreSample'];
    if (!inventory || !last || Date.now() - Date.parse(last) >= restoreInterval)
      restoreSample = await verifyRestoreSample(reader, reconciliation, versions);

    const { organizationId } = synthetic.target;
    const recent = await verifyRecentDelivery(reader, versions, cutoff, organizationId);
    if (recent?.status === 'verified') {
      delivery = recent;
      copySource = 'publication';
    } else if (recent) {
      // A synthetic copy can still pass, so report the unreadable file as a failed restore.
      restoreSample = { status: 'failed', checkedAt: recent.checkedAt, checked: 1, failures: 1 };
    }
    if (restoreSample) {
      const { status, checkedAt } = restoreSample;
      next.restoreVerifiedAt = status === 'verified' ? checkedAt : null;
      // A failed restore contradicts the scan, so the next run reads every file again.
      if (status === 'failed') next.previousVerifiedCutoff = null;
      await submit({ restoreSample });
    }
  }

  // With recording off an upload gets no ledger entry, so it could never be verified or released.
  if (!delivery && reconciliation.status !== 'disabled') {
    delivery = await checkSyntheticCopy(deps);
    copySource = 'synthetic';
  }
  if (delivery) await submit({ delivery });
  const verified =
    reconciliation.status === 'verified' &&
    results.restoreSample?.status !== 'failed' &&
    delivery?.status === 'verified';
  const cleanup =
    verified && inventory
      ? await releaseSyntheticCopies(synthetic.target, synthetic.account, reader, inventory)
      : { released: 0, failures: 0 };

  const status = await finish(verified && exports.status === 'healthy' && cleanup.failures === 0);
  return { status, results, copySource, cleanup, unsubmitted, next };
}
