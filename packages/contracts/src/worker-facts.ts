import { z } from 'zod';

export const maritalStatuses = ['married', 'single', 'divorced', 'widowed'] as const;
export const maritalStatusSchema = z.enum(maritalStatuses);
export type MaritalStatus = z.infer<typeof maritalStatusSchema>;

export const maritalStatusLabels: Record<MaritalStatus, string> = {
  married: 'Căsătorit(ă)',
  single: 'Necăsătorit(ă)',
  divorced: 'Divorțat(ă)',
  widowed: 'Văduv(ă)',
};

export const workerFactsSchema = z
  .object({
    corCode: z
      .string()
      .regex(/^\d{6}$/)
      .nullable(),
    citizenship: z.string().trim().min(1).max(100).nullable(),
    firstEmploymentOn: z.iso.date().nullable(),
    occupationStartedOn: z.iso.date().nullable(),
    maritalStatus: maritalStatusSchema.nullable(),
    childrenInCare: z.int().min(0).max(32767).nullable(),
    minorChildrenInCare: z.int().min(0).max(32767).nullable(),
    otherDependants: z.int().min(0).max(32767).nullable(),
  })
  .meta({ id: 'WorkerFacts' });

export type WorkerFacts = z.infer<typeof workerFactsSchema>;

export const workerFactsPatchSchema = workerFactsSchema
  .partial()
  .refine(
    (facts) =>
      facts.childrenInCare == null ||
      facts.minorChildrenInCare == null ||
      facts.minorChildrenInCare <= facts.childrenInCare,
    { path: ['minorChildrenInCare'], message: 'Cannot exceed the number of children in care.' }
  )
  .meta({ id: 'WorkerFactsPatch' });

export const updateWorkerFactsRequestSchema = workerFactsPatchSchema.refine(
  (facts) => Object.keys(facts).length > 0,
  'At least one field is required.'
);

export type UpdateWorkerFactsRequest = z.infer<typeof updateWorkerFactsRequestSchema>;
