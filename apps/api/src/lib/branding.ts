/**
 * Whether the organization's documents carry the SSM Ușor line (docs/document-branding.md). The
 * database answers through a computed field, so the generated types cannot tell it is never null.
 */
export const printsBranding = (organization: { prints_branding: boolean | null } | null) =>
  organization?.prints_branding ?? true;
