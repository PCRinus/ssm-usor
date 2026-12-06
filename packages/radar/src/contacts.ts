import { unitEmail } from './institutii';
import {
  approximatePosition,
  type LocalityIndex,
  mergeContact,
  withdrawContact,
} from './organizations';
import type { Place } from './overture';
import type { Contact, Organization } from './types';

const fromPlace = (value: string | null): Contact | null =>
  value ? { value, source: 'overture' } : null;

const same = (a: Organization, b: Organization) => JSON.stringify(a) === JSON.stringify(b);

// A place no longer matched takes back what it gave: its contacts and its exact position.
export function applyPlaces(
  organizations: readonly Organization[],
  matches: ReadonlyMap<string, Place>,
  localities: LocalityIndex
) {
  const changed: Organization[] = [];
  const counts = { matched: 0, phone: 0, email: 0, website: 0, exact: 0, locality: 0, none: 0 };
  for (const organization of organizations) {
    const place = matches.get(organization.cui);
    const next: Organization = { ...organization };
    if (place) {
      counts.matched++;
      next.phone = mergeContact(
        'phone',
        withdrawContact(next.phone, 'overture'),
        fromPlace(place.phone)
      );
      next.email = mergeContact(
        'email',
        withdrawContact(next.email, 'overture'),
        fromPlace(place.email)
      );
      next.website = mergeContact(
        'website',
        withdrawContact(next.website, 'overture'),
        fromPlace(place.website)
      );
      next.position = { lat: place.lat, lon: place.lon, precision: 'exact' };
    } else {
      next.phone = withdrawContact(next.phone, 'overture');
      next.email = withdrawContact(next.email, 'overture');
      next.website = withdrawContact(next.website, 'overture');
      next.position = approximatePosition({ ...next, position: null }, localities);
    }
    if (next.phone?.source === 'overture') counts.phone++;
    if (next.email?.source === 'overture') counts.email++;
    if (next.website?.source === 'overture') counts.website++;
    counts[next.position?.precision ?? 'none']++;
    if (!same(organization, next)) changed.push(next);
  }
  return { changed, counts };
}

export function applyUnitEmails(
  organizations: readonly Organization[],
  index: ReadonlyMap<string, string | null>
) {
  const changed: Organization[] = [];
  let matched = 0;
  for (const organization of organizations) {
    const email = unitEmail(organization, index);
    const next: Organization = {
      ...organization,
      email: email
        ? mergeContact('email', organization.email, { value: email, source: 'institutii_publice' })
        : withdrawContact(organization.email, 'institutii_publice'),
    };
    if (email) matched++;
    if (!same(organization, next)) changed.push(next);
  }
  return { changed, matched };
}
