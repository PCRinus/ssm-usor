import { z } from 'zod';

const count = z.number().int().min(0);

export const adminNumbersQuerySchema = z.object({
  includeTests: z.stringbool().default(false),
});

export const adminNumbersFeatureSchema = z.enum([
  'any',
  'documents',
  'trainings',
  'tests',
  'signatures',
  'imports',
]);

export type AdminNumbersFeature = z.infer<typeof adminNumbersFeatureSchema>;

// Totals only, never an organization or a person (ADR 056). Each share comes as its two counts.
export const adminNumbersSchema = z.object({
  // How many test organizations there are, whether the totals count them or not.
  tests: count,
  organizations: z.object({
    trial: count,
    planChosen: count,
    paying: count,
    pastDue: count,
    trialOver: count,
    canceled: count,
    noSubscription: count,
  }),
  payingByPlan: z.object({ start: count, profesional: count, enterprise: count }),
  // `observed` are those created at least seven days ago, the only ones `started` can judge.
  newByWeek: z.array(
    z.object({ week: z.iso.date(), created: count, observed: count, started: count })
  ),
  trials: z.object({ ended: count, converted: count, paidLater: count }),
  repeatUse: z.array(
    z.object({
      feature: adminNumbersFeatureSchema,
      usedBefore: count,
      usedAgain: count,
      usedRecently: count,
    })
  ),
  signing: z.object({
    signed: count,
    partlySigned: count,
    nothingSigned: count,
    wrongCode: count,
    notEntered: count,
  }),
});

export type AdminNumbers = z.infer<typeof adminNumbersSchema>;
