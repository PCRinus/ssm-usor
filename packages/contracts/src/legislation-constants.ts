export const legalActStatuses = ['in_force', 'repealed'] as const;
export type LegalActStatus = (typeof legalActStatuses)[number];

export const legalChangeResolutions = ['open', 'no_impact', 'template_version'] as const;
export type LegalChangeResolution = (typeof legalChangeResolutions)[number];

export const legalChangeOutcomes = ['no_impact', 'quote_differs', 'needs_review'] as const;
export type LegalChangeOutcome = (typeof legalChangeOutcomes)[number];

export const legalActDomains = ['ssm', 'su'] as const;
export type LegalActDomain = (typeof legalActDomains)[number];

export const legalAmendmentOperations = [
  'modified',
  'supplemented',
  'inserted',
  'repealed',
  'other',
] as const;
