/**
 * Whether the organization's documents carry the SSM Ușor line (docs/document-branding.md). The
 * database answers through a computed field, so the generated types cannot tell it is never null.
 */
export const printsBranding = (organization: { prints_branding: boolean | null } | null) =>
  organization?.prints_branding ?? true;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function valueChanged(printed: unknown, current: unknown): boolean {
  if (Array.isArray(printed)) {
    return (
      !Array.isArray(current) ||
      printed.length !== current.length ||
      printed.some((item, index) => valueChanged(item, current[index]))
    );
  }
  if (isPlainObject(printed)) {
    if (!isPlainObject(current)) return true;
    return Object.entries(printed).some(([key, value]) => {
      if (value === undefined) return false;
      if (!(key in current) || current[key] === undefined) return true;
      return valueChanged(value, current[key]);
    });
  }
  return printed !== current;
}

/**
 * Whether a draft would print something else now, going by the paths its snapshot holds: extra
 * keys on `current` are ignored, while every key recorded in `printed` must still match and
 * every list keep its length. The SSM Ușor line does not count: it is a setting of the
 * organization, and switching it, or a trial ending, must not tell users to generate every
 * draft again and lose what they wrote in it.
 */
export function printedDataChanged(
  printed: Record<string, unknown>,
  current: Record<string, unknown>
): boolean {
  return Object.entries(printed).some(([name, value]) => {
    if (name === 'branding' || value === undefined) return false;
    if (!(name in current) || current[name] === undefined) return true;
    return valueChanged(value, current[name]);
  });
}
