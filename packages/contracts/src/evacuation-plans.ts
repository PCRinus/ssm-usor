import { z } from 'zod';

export const evacuationPlanSummarySchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  clientName: z.string(),
  workplaceId: z.uuid(),
  workplaceName: z.string(),
  locality: z.string().nullable(),
  archived: z.boolean(),
  editable: z.boolean(),
  levelTitle: z.string(),
  paperFormat: z.enum(['A3', 'A4', 'A4_landscape']),
  postingPoints: z.int().nonnegative(),
  version: z.int().positive(),
  updatedAt: z.iso.datetime({ offset: true }),
});

export const evacuationPlanListResponseSchema = z.object({
  items: z.array(
    evacuationPlanSummarySchema.extend({ linkedInventoryIds: z.array(z.string()).optional() })
  ),
});
export const evacuationPlanResponseSchema = z.object({
  plan: evacuationPlanSummarySchema.extend({ scene: z.string() }),
});
export const saveEvacuationPlanRequestSchema = z.object({
  clientId: z.uuid(),
  workplaceId: z.uuid(),
  expectedVersion: z.int().nonnegative(),
  scene: z.string().min(2).max(1_000_000),
  pdfBase64: z.string().max(8_000_000).pipe(z.base64()),
});
export type EvacuationPlanSummary = z.infer<typeof evacuationPlanSummarySchema>;
