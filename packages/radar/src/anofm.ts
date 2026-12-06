import { type CountyCode, countyCodeSchema, isValidCui, normalizeCui } from '@ssm-usor/contracts';
import { z } from 'zod';

import { isDate, signalExpiry } from './dates';
import { type HttpClient, sleep } from './http';
import { isSoleTraderName } from './legal-forms';
import { cleanText, localityName } from './names';
import type { HiringFacts, Signal } from './types';

export const anofmApi = 'https://mediere.anofm.ro/api/entity';
export const anofmOfferUrl = (id: number) =>
  `https://mediere.anofm.ro/app/module/mediere/job/${id}`;
export const anofmPageSize = 200;
export const anofmPauseMs = 1_000;

// The offer's contact person, phone and e-mail were published for applicants, not for Radar:
// they are left out of the schema so they never enter memory.
const offerSchema = z.object({
  id: z.number().int().positive(),
  created_at: z.string(),
  employer_name: z.string().nullable(),
  employer_tax_code: z.union([z.string(), z.number()]).transform(String).nullable(),
  occupation: z.string().nullable(),
  open_positions: z.number().int().nullable(),
  county_id: z.number().int().nullable(),
  address_locality_name: z.string().nullable(),
  job_expiry_date: z.string().nullable(),
});

export type AnofmOffer = z.infer<typeof offerSchema>;

const pageSchema = z.object({
  rows: z.array(z.unknown()),
  total: z.number().int(),
});

const countySchema = z.object({ id: z.number().int(), code: z.string() });

// ANOFM numbers its counties itself; its county list carries the vehicle codes we use.
export function anofmCountyMap(rows: readonly unknown[]) {
  const map = new Map<number, CountyCode>();
  for (const row of rows) {
    const county = countySchema.parse(row);
    map.set(county.id, countyCodeSchema.parse(county.code.trim().toUpperCase()));
  }
  if (map.size !== 42) throw new Error(`ANOFM lists ${map.size} counties, not 42.`);
  return map;
}

export function readOffers(rows: readonly unknown[]) {
  const offers: AnofmOffer[] = [];
  let unreadable = 0;
  for (const row of rows) {
    const offer = offerSchema.safeParse(row);
    if (offer.success) offers.push(offer.data);
    else unreadable++;
  }
  return { offers, unreadable };
}

export type OfferOutcome =
  | { signal: Signal; employerName: string }
  | { skipped: 'no_cui' | 'sole_trader' | 'expired' | 'incomplete' };

export function offerSignal(
  offer: AnofmOffer,
  counties: ReadonlyMap<number, CountyCode>,
  today: string
): OfferOutcome {
  const cui = normalizeCui(offer.employer_tax_code ?? '')?.cui;
  if (!cui || !isValidCui(cui)) return { skipped: 'no_cui' };
  const employerName = cleanText(offer.employer_name);
  const occupation = cleanText(offer.occupation);
  const createdOn = offer.created_at.slice(0, 10);
  if (!employerName || !occupation || !isDate(createdOn)) return { skipped: 'incomplete' };
  if (isSoleTraderName(employerName)) return { skipped: 'sole_trader' };
  const closesOn = offer.job_expiry_date?.slice(0, 10);
  const expiresOn = closesOn && isDate(closesOn) ? closesOn : signalExpiry(createdOn);
  if (expiresOn < today) return { skipped: 'expired' };
  const workCountyCode = offer.county_id === null ? null : (counties.get(offer.county_id) ?? null);
  const facts: HiringFacts = {
    occupation: occupation.toLocaleLowerCase('ro'),
    openPositions: Math.max(1, offer.open_positions ?? 1),
    workLocality: localityName(offer.address_locality_name, workCountyCode),
    workCountyCode,
    offerId: offer.id,
  };
  return {
    employerName,
    signal: {
      cui,
      kind: 'angajeaza',
      strength: 1,
      happenedOn: createdOn,
      expiresOn,
      facts,
      source: 'anofm',
      sourceRef: String(offer.id),
      sourceUrl: anofmOfferUrl(offer.id),
    },
  };
}

export async function fetchAnofmCounties(http: HttpClient) {
  const page = pageSchema.parse(
    await http.json(`${anofmApi}/vw_public_county`, {
      method: 'POST',
      body: JSON.stringify({ current: 1, rowCount: 100 }),
    })
  );
  return anofmCountyMap(page.rows);
}

// Pages are read newest first; an offer published while the run reads may push one already read
// onto the next page, so offers are kept by id.
export async function fetchAnofmOffers(
  http: HttpClient,
  options: { pageSize?: number; pauseMs?: number; log?: (line: string) => void } = {}
) {
  const pageSize = options.pageSize ?? anofmPageSize;
  const offers = new Map<number, AnofmOffer>();
  let unreadable = 0;
  let total: number;
  for (let current = 1; ; current++) {
    if (current > 1) await sleep(options.pauseMs ?? anofmPauseMs);
    const page = pageSchema.parse(
      await http.json(`${anofmApi}/vw_public_job_posting`, {
        method: 'POST',
        body: JSON.stringify({ current, rowCount: pageSize, sort: { created_at: 'desc' } }),
      })
    );
    total = page.total;
    const read = readOffers(page.rows);
    unreadable += read.unreadable;
    for (const offer of read.offers) offers.set(offer.id, offer);
    if (current % 10 === 0) options.log?.(`ANOFM: ${offers.size} of ${total} offers read`);
    if (page.rows.length < pageSize || current * pageSize >= total) break;
  }
  return {
    offers: [...offers.values()],
    unreadable,
    total,
    // An empty answer or a changed format would otherwise read as "every offer has closed".
    complete:
      total > 0 && unreadable <= Math.max(10, total / 100) && offers.size + unreadable >= total,
  };
}
