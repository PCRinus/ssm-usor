import { foldText } from './fold-text';
import { sameName } from './name-match';

type Workplace = {
  id: string;
  name: string;
  addressLine: string | null;
  locality?: string | null;
  countyCode?: string | null;
  isRegisteredOffice?: boolean;
};

const key = (value: unknown) => foldText(String(value ?? ''));
const shortName = (name: string) => name.replace(/^punct(?:ul)? de lucru /u, '');
const conflict = (a: unknown, b: unknown) => !!key(a) && !!key(b) && key(a) !== key(b);

// Like existingId on a saved choice, null means a new site. Undefined requires a decision.
export function importWorkplaceTarget(
  values: Record<string, unknown>,
  sites: readonly Workplace[],
  chosen?: string | null,
  sources: readonly { quote: string }[] = []
): string | null | undefined {
  const officeExists =
    values.isRegisteredOffice === true && sites.some((s) => s.isRegisteredOffice);
  if (chosen === null) return officeExists ? undefined : null;
  if (chosen !== undefined) return sites.find((s) => s.id === chosen)?.id;

  const name = key(values.name);
  const street = key(values.addressLine);
  const similar = (site: Workplace) =>
    name && (sameName(name, site.name) || shortName(name) === shortName(key(site.name)));
  const named = sites.filter((s) => name && key(s.name) === name);
  const addressed = sites.filter((s) => street && key(s.addressLine) === street);
  const matches =
    named.length && addressed.length
      ? named.filter((s) => addressed.includes(s))
      : named.length
        ? named
        : addressed;
  if (named.length || addressed.length) {
    const site = matches[0];
    if (
      matches.length !== 1 ||
      !site ||
      (!named.length && sites.some((other) => other !== site && similar(other))) ||
      conflict(values.addressLine, site.addressLine) ||
      conflict(values.locality, site.locality) ||
      conflict(values.countyCode, site.countyCode) ||
      conflict(values.isRegisteredOffice, site.isRegisteredOffice)
    )
      return undefined;
    return site.id;
  }
  const labels = new Set(sources.map(({ quote }) => shortName(key(quote))).filter(Boolean));
  return officeExists ||
    sites.some((site) => similar(site) || labels.has(shortName(key(site.name))))
    ? undefined
    : null;
}
