import { type CountyCode, foldText } from '@ssm-usor/contracts';

import { publicBody } from './legal-forms';
import { cleanEmail, countyCodeFromName } from './names';
import type { Organization } from './types';

// The list names a commune bare ("AMARU") and a town or city with its kind ("ORAS NEHOIU");
// a council or town hall buys under "COMUNA AMARU", "PRIMARIA COMUNEI AMARU" or
// "UAT JUDETUL BUZAU". A county and its seat city share a name, so the kind stays in the key.
const countyWords = /^(?:judetul|judet|consiliul judetean)\s+/u;
const localWords =
  /^(?:primaria\s+(?:comunei|orasului|municipiului|comuna|orasul|oras|municipiul)?|comuna|orasul|oras|municipiul)\s*/u;
const unitWords = /^(?:uat|unitatea administrativ teritoriala)\s+/u;

function unitKey(name: string, bareIsLocal: boolean) {
  const text = foldText(name).replace(unitWords, '');
  if (countyWords.test(text)) return `judet:${text.replace(countyWords, '').trim()}`;
  if (localWords.test(text)) {
    const rest = text.replace(localWords, '').trim();
    return rest ? `uat:${rest}` : null;
  }
  return bareIsLocal && text ? `uat:${text}` : null;
}

export const listedUnitKey = (name: string) => unitKey(name, true);
export const organizationUnitKey = (name: string) => unitKey(name, false);

export interface UnitContact {
  countyCode: CountyCode;
  key: string;
  email: string;
}

export function readUnitRow(row: Record<string, unknown>): UnitContact | null {
  const field = (pattern: RegExp) => {
    const name = Object.keys(row).find((key) => pattern.test(foldText(key)));
    const value = name === undefined ? null : row[name];
    return typeof value === 'string' ? value : null;
  };
  const countyCode = countyCodeFromName(field(/^denumire judet$/u));
  const unit = field(/^nume uat$/u);
  const email = cleanEmail(field(/^e ?mail$/u));
  const key = unit ? listedUnitKey(unit) : null;
  return countyCode && key && email ? { countyCode, key, email } : null;
}

// A unit listed twice with different addresses is left out rather than guessed.
export function unitContactIndex(contacts: Iterable<UnitContact>) {
  const index = new Map<string, string | null>();
  for (const contact of contacts) {
    const key = `${contact.countyCode}|${contact.key}`;
    const current = index.get(key);
    index.set(key, current === undefined || current === contact.email ? contact.email : null);
  }
  return index;
}

export function unitEmail(
  organization: Pick<Organization, 'name' | 'countyCode' | 'legalForm'>,
  index: ReadonlyMap<string, string | null>
) {
  if (organization.legalForm !== publicBody) return null;
  const key = organizationUnitKey(organization.name);
  return key ? (index.get(`${organization.countyCode}|${key}`) ?? null) : null;
}
