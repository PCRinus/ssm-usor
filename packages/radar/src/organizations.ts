import { isValidCui } from '@ssm-usor/contracts';

import { localityKey } from './names';
import type {
  Contact,
  ContactSource,
  Locality,
  Organization,
  OrganizationDetails,
  Position,
} from './types';

export type ContactField = 'phone' | 'email' | 'website';

// Earlier wins. A public body's own list beats a map listing, and the website a firm gave the
// trade register beats one a map found.
const precedence: Record<ContactField, readonly ContactSource[]> = {
  phone: ['institutii_publice', 'overture', 'anaf'],
  email: ['institutii_publice', 'overture'],
  website: ['onrc', 'institutii_publice', 'overture'],
};

export function mergeContact(
  field: ContactField,
  current: Contact | null,
  candidate: Contact | null
): Contact | null {
  if (!candidate) return current;
  if (!current) return candidate;
  const order = precedence[field];
  return order.indexOf(candidate.source) <= order.indexOf(current.source) ? candidate : current;
}

export function withdrawContact(current: Contact | null, source: ContactSource) {
  return current?.source === source ? null : current;
}

export function withDetails(
  stored: Organization | null,
  details: OrganizationDetails
): Organization {
  return {
    phone: null,
    email: null,
    website: null,
    position: null,
    ...stored,
    ...details,
  };
}

export type LocalityIndex = ReadonlyMap<string, Locality>;

export const localityIndexKey = (countyCode: string, name: string) =>
  `${countyCode}|${localityKey(name)}`;

export function indexLocalities(localities: Iterable<Locality>): LocalityIndex {
  const index = new Map<string, Locality>();
  for (const locality of localities)
    index.set(`${locality.countyCode}|${locality.nameKey}`, locality);
  return index;
}

// Before 1993 â inside a word was written î, and registers still hold some names that way
// (Sîngeorgiu de Mureș); Overture writes them as they are spelt today.
const modernSpelling = (name: string) =>
  name.replace(/(?<=\p{L})î(?=\p{L})/gu, 'â').replace(/(?<=\p{L})Î(?=\p{L})/gu, 'Â');

export function knownLocality(
  countyCode: string,
  locality: string,
  localities: LocalityIndex
): string {
  if (localities.has(localityIndexKey(countyCode, locality))) return locality;
  const modern = localities.get(localityIndexKey(countyCode, modernSpelling(locality)));
  return modern?.name ?? locality;
}

export function approximatePosition(
  organization: Organization,
  localities: LocalityIndex
): Position | null {
  if (organization.position?.precision === 'exact') return organization.position;
  const locality = localities.get(localityIndexKey(organization.countyCode, organization.locality));
  return locality ? { lat: locality.lat, lon: locality.lon, precision: 'locality' } : null;
}

// The database's own checks, so one bad row fails here with its CUI and not a whole batch there.
export function organizationProblem(organization: Organization) {
  if (!isValidCui(organization.cui)) return 'invalid CUI';
  const name = organization.name.trim();
  if (name.length < 1 || name.length > 240) return 'name length';
  const locality = organization.locality.trim();
  if (locality.length < 1 || locality.length > 120) return 'locality length';
  if (organization.caenCode !== null && !/^\d{4}$/u.test(organization.caenCode)) return 'CAEN code';
  const position = organization.position;
  if (
    position &&
    (!Number.isFinite(position.lat) ||
      !Number.isFinite(position.lon) ||
      Math.abs(position.lat) > 90 ||
      Math.abs(position.lon) > 180)
  )
    return 'position';
  return null;
}
