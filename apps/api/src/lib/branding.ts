import { stableJson } from './json';

/**
 * Whether the organization's documents carry the SSM Ușor line (docs/document-branding.md). The
 * database answers through a computed field, so the generated types cannot tell it is never null.
 */
export const printsBranding = (organization: { prints_branding: boolean | null } | null) =>
  organization?.prints_branding ?? true;

/**
 * Whether a draft would print something else now, going by the names it printed. The SSM Ușor line
 * does not count: it is a setting of the organization, and switching it, or a trial ending, must
 * not tell users to generate every draft again and lose what they wrote in it.
 */
export const printedDataChanged = (
  printed: Record<string, unknown>,
  current: Record<string, unknown>
) =>
  Object.entries(printed).some(
    ([name, value]) => name !== 'branding' && stableJson(current[name]) !== stableJson(value)
  );
