import { type CountyCode, countyCodeSchema } from '@ssm-usor/contracts';
import { z } from 'zod';

import { sqlString } from './duckdb';
import { cleanEmail, cleanText, cleanWebsite, localityKey, nameKey } from './names';
import { publishedPhone } from './phones';
import type { Locality, Organization } from './types';

export const overtureBucket = 'https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com';

export function latestRelease(listing: string) {
  const releases = [...listing.matchAll(/<Prefix>release\/(\d{4}-\d{2}-\d{2}\.\d+)\/<\/Prefix>/gu)]
    .map((match) => match[1]!)
    .sort();
  const latest = releases.at(-1);
  if (!latest) throw new Error("Overture's bucket lists no release.");
  return latest;
}

const romania = { xmin: 20.2, xmax: 29.8, ymin: 43.6, ymax: 48.3 };

// Overture's addresses rarely carry a county, so each place takes the county of the commune or town
// area that holds it. Only the row groups inside Romania's box are fetched.
export function overtureSql(release: string, places: string, localities: string) {
  const path = (theme: string, type: string) =>
    sqlString(`s3://overturemaps-us-west-2/release/${release}/theme=${theme}/type=${type}/*`);
  return `INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;
CREATE SECRET (TYPE s3, REGION 'us-west-2');
CREATE TABLE areas AS
  SELECT subtype, names.primary AS name, region, geometry
  FROM read_parquet(${path('divisions', 'division_area')}, hive_partitioning = 1)
  WHERE country = 'RO' AND subtype IN ('county', 'region') AND is_land;
COPY (
  SELECT id, names.primary AS name, region, class, population,
         ST_X(geometry) AS lon, ST_Y(geometry) AS lat
  FROM read_parquet(${path('divisions', 'division')}, hive_partitioning = 1)
  WHERE country = 'RO' AND subtype = 'locality' AND names.primary IS NOT NULL
) TO ${sqlString(localities)} (FORMAT json);
CREATE TABLE places AS
  SELECT id, names.primary AS name, addresses[1].locality AS locality, phones, emails, websites,
         geometry
  FROM read_parquet(${path('places', 'place')}, hive_partitioning = 1)
  WHERE bbox.xmin BETWEEN ${romania.xmin} AND ${romania.xmax}
    AND bbox.ymin BETWEEN ${romania.ymin} AND ${romania.ymax}
    AND addresses[1].country = 'RO'
    AND names.primary IS NOT NULL
    AND coalesce(operating_status, 'open') = 'open';
COPY (
  SELECT p.id, any_value(p.name) AS name, any_value(p.locality) AS locality,
         any_value(u.name) AS uat, any_value(coalesce(u.region, r.region)) AS region,
         any_value(p.phones) AS phones, any_value(p.emails) AS emails,
         any_value(p.websites) AS websites,
         any_value(ST_X(p.geometry)) AS lon, any_value(ST_Y(p.geometry)) AS lat
  FROM places p
  LEFT JOIN (SELECT * FROM areas WHERE subtype = 'county') u
    ON ST_Intersects(u.geometry, p.geometry)
  LEFT JOIN (SELECT * FROM areas WHERE subtype = 'region') r
    ON u.name IS NULL AND ST_Intersects(r.geometry, p.geometry)
  GROUP BY p.id
) TO ${sqlString(places)} (FORMAT json);`;
}

const regionCounty = (region: string | null | undefined) => {
  const code = countyCodeSchema.safeParse(/^RO-([A-Z]{1,2})$/u.exec(region ?? '')?.[1]);
  return code.success ? code.data : null;
};

const strings = z.array(z.string()).nullable().catch(null);

const placeRowSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  locality: z.string().nullable().catch(null),
  uat: z.string().nullable().catch(null),
  region: z.string().nullable().catch(null),
  phones: strings,
  emails: strings,
  websites: strings,
  lon: z.number(),
  lat: z.number(),
});

export interface Place {
  id: string;
  name: string;
  nameKey: string;
  countyCode: CountyCode;
  localityKeys: string[];
  phone: string | null;
  email: string | null;
  website: string | null;
  lat: number;
  lon: number;
}

const first = <T>(values: readonly string[] | null, clean: (value: string) => T | null) => {
  for (const value of values ?? []) {
    const cleaned = clean(value);
    if (cleaned) return cleaned;
  }
  return null;
};

export function readPlace(row: unknown): Place | null {
  const parsed = placeRowSchema.safeParse(row);
  if (!parsed.success) return null;
  const place = parsed.data;
  const countyCode = regionCounty(place.region);
  const name = cleanText(place.name);
  if (!countyCode || !name) return null;
  const keys = countyCode === 'B' ? ['bucuresti'] : [place.locality, place.uat];
  const localityKeys = [
    ...new Set(keys.map((key) => (key ? localityKey(key) : '')).filter(Boolean)),
  ];
  return {
    id: place.id,
    name,
    nameKey: nameKey(name),
    countyCode,
    localityKeys,
    phone: first(place.phones, publishedPhone),
    email: first(place.emails, cleanEmail),
    website: first(place.websites, cleanWebsite),
    lat: place.lat,
    lon: place.lon,
  };
}

const localityRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  region: z.string().nullable(),
  class: z.string().nullable().catch(null),
  population: z.number().nullable().catch(null),
  lon: z.number(),
  lat: z.number(),
});

const classRank: Record<string, number> = { city: 0, town: 1, village: 2, hamlet: 3 };

// radar_localities holds one centre per name in a county. Villages share names, so the larger
// kind of place wins, then the more populous, then the lower id, the same on every run.
export function localitiesFromDivisions(rows: Iterable<unknown>) {
  const chosen = new Map<string, { locality: Locality; rank: number[]; id: string }>();
  let collisions = 0;
  for (const row of rows) {
    const parsed = localityRowSchema.safeParse(row);
    if (!parsed.success) continue;
    const division = parsed.data;
    const countyCode = regionCounty(division.region);
    const name = cleanText(division.name);
    if (!countyCode || !name) continue;
    const key = localityKey(name);
    if (!key) continue;
    const rank = [classRank[division.class ?? ''] ?? 4, -(division.population ?? 0)];
    const candidate = {
      locality: { countyCode, name, nameKey: key, lat: division.lat, lon: division.lon },
      rank,
      id: division.id,
    };
    const indexKey = `${countyCode}|${key}`;
    const current = chosen.get(indexKey);
    if (!current) {
      chosen.set(indexKey, candidate);
      continue;
    }
    collisions++;
    const better =
      rank[0]! - current.rank[0]! ||
      rank[1]! - current.rank[1]! ||
      (division.id < current.id ? -1 : 1);
    if (better < 0) chosen.set(indexKey, candidate);
  }
  return { localities: [...chosen.values()].map((entry) => entry.locality), collisions };
}

export const minimumNameKeyLength = 3;

// ADR 049: Overture has no CUI, so a place is an organisation's only when it is the one place in
// that locality with the organisation's name, and the organisation the only one there with it.
// Anything less certain stays unmatched: a wrong firm's number is worse than none.
export function matchPlaces(
  organizations: Iterable<Pick<Organization, 'cui' | 'name' | 'countyCode' | 'locality'>>,
  places: Iterable<Place>
) {
  const placesByKey = new Map<string, Place[]>();
  for (const place of places) {
    if (place.nameKey.length < minimumNameKeyLength) continue;
    for (const locality of place.localityKeys) {
      const key = `${place.countyCode}|${locality}|${place.nameKey}`;
      const list = placesByKey.get(key);
      if (!list) placesByKey.set(key, [place]);
      else if (!list.some((existing) => existing.id === place.id)) list.push(place);
    }
  }
  const organizationsByKey = new Map<string, string[]>();
  for (const organization of organizations) {
    const name = nameKey(organization.name);
    if (name.length < minimumNameKeyLength) continue;
    const key = `${organization.countyCode}|${localityKey(organization.locality)}|${name}`;
    organizationsByKey.set(key, [...(organizationsByKey.get(key) ?? []), organization.cui]);
  }
  const matches = new Map<string, Place>();
  let ambiguous = 0;
  for (const [key, cuis] of organizationsByKey) {
    const candidates = placesByKey.get(key);
    if (!candidates) continue;
    if (candidates.length === 1 && cuis.length === 1) matches.set(cuis[0]!, candidates[0]!);
    else ambiguous += cuis.length;
  }
  return { matches, ambiguous };
}
