import { z } from 'zod';

import type { SnapshotObligation } from './coverage';
import type { reconcileSnapshot } from './reconcile';
import { checkVerifiedObligations, precedes, verifyStoredVersion } from './retention';
import type { BackupReader } from './storage';
import { fileObligationSchema, utc } from './supabase';

const sampleSize = 10;
const week = 7 * 86_400_000;
const firstMonday = Date.UTC(1970, 0, 5);
const maxCoverageAge = 26 * 60 * 60_000;
const clockSkew = 5000;
export const restoreReportSchema = z
  .strictObject({
    status: z.literal('verified'),
    snapshotId: z.uuid().lowercase(),
    verifiedCutoff: utc,
    itemCount: z.int().positive(),
    verifiedVersions: z.int().positive(),
    errors: z.literal(0),
    gapPositions: z.tuple([]),
  })
  .refine((r) => r.verifiedVersions <= r.itemCount);

type ReconciliationReport = Awaited<ReturnType<typeof reconcileSnapshot>>;

function selectSample(
  report: ReconciliationReport,
  obligations: readonly SnapshotObligation[],
  checkedAt: string
) {
  const { verifiedCutoff, verifiedVersions } = restoreReportSchema.parse(report);
  const now = Date.parse(checkedAt);
  if (
    precedes(checkedAt, verifiedCutoff) ||
    precedes(verifiedCutoff, new Date(now - maxCoverageAge).toISOString())
  )
    return [];

  const live = z.array(fileObligationSchema).length(verifiedVersions).parse(obligations);
  checkVerifiedObligations(live, checkedAt, verifiedCutoff);
  const latestRetirement = new Date(now + clockSkew).toISOString();
  if (
    live.some(
      ({ retirement }) =>
        retirement &&
        (precedes(retirement.retiredAt, verifiedCutoff) ||
          precedes(latestRetirement, retirement.retiredAt))
    )
  )
    return [];

  live.sort((a, b) => (a.manifest.versionId < b.manifest.versionId ? -1 : 1));
  const start = Math.floor((now - firstMonday) / week) * sampleSize;
  return Array.from(
    { length: Math.min(live.length, sampleSize) },
    (_, i) => live[(start + i) % live.length]!
  );
}

export async function verifyRestoreSample(
  reader: BackupReader,
  report: ReconciliationReport,
  obligations: readonly SnapshotObligation[]
) {
  const checkedAt = new Date().toISOString();
  let sample: SnapshotObligation[];
  try {
    sample = selectSample(report, obligations, checkedAt);
  } catch {
    sample = [];
  }
  let failures = 0;
  for (const version of sample) {
    try {
      const { retirement } = await verifyStoredVersion(
        reader,
        version,
        report.verifiedCutoff ?? undefined
      );
      if (
        retirement &&
        precedes(new Date(Date.now() + clockSkew).toISOString(), retirement.retiredAt)
      )
        failures++;
    } catch {
      failures++;
    }
  }
  return {
    status: sample.length > 0 && failures === 0 ? 'verified' : 'failed',
    checkedAt,
    checked: sample.length,
    failures,
  } as const;
}
