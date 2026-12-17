import { z } from 'zod';

import { utc } from './time';

const snapshotId = z.uuid().lowercase();
const count = z.int().nonnegative();
const totals = { startedAt: utc, snapshotId, itemCount: count, verifiedVersions: count };

const verifiedReportSchema = z
  .strictObject({
    ...totals,
    status: z.literal('verified'),
    verifiedCutoff: utc,
    errors: z.literal(0),
    gapPositions: z.tuple([]),
  })
  .refine(
    (r) => r.verifiedVersions <= r.itemCount && (r.itemCount === 0 || r.verifiedVersions > 0)
  );

export const restoreReportSchema = verifiedReportSchema.refine((r) => r.verifiedVersions > 0);

export const coverageReportSchema = z.union([
  verifiedReportSchema,
  z
    .strictObject({
      ...totals,
      status: z.literal('incomplete'),
      capturedAt: utc,
      verifiedCutoff: z.null(),
      errors: z.int().positive(),
      gapPositions: z.array(z.int().positive()).max(10),
    })
    .refine(
      (r) =>
        r.verifiedVersions <= r.itemCount &&
        r.gapPositions.every((p) => p <= r.itemCount) &&
        r.gapPositions.length <= r.errors
    ),
  z.strictObject({
    status: z.literal('failed'),
    startedAt: utc,
    capturedAt: utc.nullable(),
    snapshotId: snapshotId.nullable(),
    verifiedCutoff: z.null(),
  }),
  z.strictObject({
    status: z.literal('disabled'),
    startedAt: utc,
    snapshotId,
    verifiedCutoff: z.null(),
  }),
]);
