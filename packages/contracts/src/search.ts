import { z } from 'zod';

import { listSearchSchema } from './list';

// ADR 052. Shorter terms find only the app's pages and help, which the box matches itself.
export const searchMinLength = 3;
export const searchGroupLimit = 5;

export const searchQuerySchema = z.object({
  q: listSearchSchema.min(searchMinLength),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const searchClientHitSchema = z.object({
  id: z.uuid(),
  legalName: z.string(),
  cui: z.string(),
  vatPayer: z.boolean(),
  locality: z.string().nullable(),
  currentEmployeeCount: z.int().min(0),
  archived: z.boolean(),
});

export const searchOfferHitSchema = z.object({
  id: z.uuid(),
  legalName: z.string(),
  cui: z.string(),
  vatPayer: z.boolean(),
  locality: z.string().nullable(),
  archived: z.boolean(),
});

export const searchEmployeeHitSchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  clientLegalName: z.string(),
  lastName: z.string(),
  firstName: z.string(),
  jobTitle: z.string(),
  employeeNumber: z.string().nullable(),
  former: z.boolean(),
  clientArchived: z.boolean(),
});

function searchGroupSchema<Hit extends z.ZodType>(hit: Hit) {
  return z.object({
    items: z.array(hit).max(searchGroupLimit),
    // More matches than the box shows; the member narrows the term or opens the list.
    more: z.boolean(),
  });
}

export const searchResponseSchema = z.object({
  clients: searchGroupSchema(searchClientHitSchema),
  offers: searchGroupSchema(searchOfferHitSchema),
  employees: searchGroupSchema(searchEmployeeHitSchema),
});

export type SearchClientHit = z.infer<typeof searchClientHitSchema>;
export type SearchOfferHit = z.infer<typeof searchOfferHitSchema>;
export type SearchEmployeeHit = z.infer<typeof searchEmployeeHitSchema>;
export type SearchResponse = z.infer<typeof searchResponseSchema>;
