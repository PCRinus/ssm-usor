import { z } from 'zod';

// What a plan includes beyond its limits (ADR 029). The database decides each one; the app only
// reflects it. A trial has Profesional's, a plan chosen during it included.
export const planFeaturesSchema = z.object({
  // Offers and their contracts. Without them the existing offers are read, archived, restored
  // and turned into clients, and nothing else about them changes.
  offers: z.boolean(),
  // Radar (ADR 049) follows offers, and is also switched per environment.
  radar: z.boolean(),
});

export type PlanFeatures = z.infer<typeof planFeaturesSchema>;

/**
 * The SSM Ușor line in the footer of generated documents (docs/document-branding.md). It is on by
 * default and a plan without the choice always prints it, whatever was chosen before.
 */
export const documentBrandingSchema = z.object({
  showsBranding: z.boolean(),
  canHideBranding: z.boolean(),
});

export type DocumentBranding = z.infer<typeof documentBrandingSchema>;

export const updateDocumentBrandingRequestSchema = documentBrandingSchema.pick({
  showsBranding: true,
});

export type UpdateDocumentBrandingRequest = z.infer<typeof updateDocumentBrandingRequestSchema>;

// The `reason` of the 403 the choice answers on a plan without it.
export const brandingNotInPlanReason = 'branding_not_in_plan';

// The `reason` of the 403 every change to an offer answers on a plan without offers.
export const offersNotInPlanReason = 'offers_not_in_plan';
