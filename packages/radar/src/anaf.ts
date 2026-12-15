import { countyCodeSchema } from '@ssm-usor/contracts';
import { z } from 'zod';

import { isDate } from './dates';
import { type HttpClient, sleep } from './http';
import {
  anafExclusion,
  anafLegalForm,
  type AnafStanding,
  type Exclusion,
  isRegisteredCompany,
} from './legal-forms';
import { cleanText, localityName } from './names';
import { anafPhone } from './phones';
import type { OrganizationDetails } from './types';

export const anafLookupUrl = 'https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva';
// ANAF's documented limits for this service: 100 CUIs a request, one request a second.
export const anafBatchSize = 100;
export const anafPauseMs = 1_100;

const text = z.union([z.string(), z.number()]).transform(String).catch('');

const anafEntrySchema = z.object({
  date_generale: z.object({
    cui: z.coerce.string(),
    denumire: text,
    nrRegCom: text,
    cod_CAEN: text,
    stare_inregistrare: text,
    telefon: text,
    forma_juridica: text,
    forma_organizare: text,
    data_inregistrare: text,
  }),
  stare_inactiv: z
    .object({ statusInactivi: z.boolean().catch(false), dataRadiere: text })
    .catch({ statusInactivi: false, dataRadiere: '' }),
  adresa_sediu_social: z
    .object({
      sdenumire_Localitate: text,
      sdenumire_Strada: text,
      snumar_Strada: text,
      scod_JudetAuto: text,
    })
    .partial()
    .catch({}),
});

const anafResponseSchema = z.object({
  found: z.array(z.unknown()).catch([]),
  notFound: z.array(z.unknown()).catch([]),
});

export type AnafEntry = z.infer<typeof anafEntrySchema>;

export interface AnafRecord {
  cui: string;
  details: OrganizationDetails | null;
  exclusion: Exclusion | null;
  phone: string | null;
  registeredOn: string | null;
}

export function addressLine(parts: (string | null | undefined)[]) {
  const [street, number, ...rest] = parts.map((part) => cleanText(part));
  const line = [street, number ? `nr. ${number}` : null, ...rest].filter(Boolean).join(', ');
  return line ? line.slice(0, 300) : null;
}

export function readAnafEntry(entry: AnafEntry): AnafRecord {
  const general = entry.date_generale;
  const office = entry.adresa_sediu_social;
  const name = cleanText(general.denumire) ?? '';
  const standing: AnafStanding = {
    formaJuridica: general.forma_juridica,
    formaOrganizare: general.forma_organizare,
    nrRegCom: general.nrRegCom,
    stareInregistrare: general.stare_inregistrare,
    inactive: entry.stare_inactiv.statusInactivi,
    struckOffOn: entry.stare_inactiv.dataRadiere,
  };
  const exclusion = anafExclusion(name, standing);
  const county = countyCodeSchema.safeParse(office.scod_JudetAuto?.trim().toUpperCase());
  const locality = county.success ? localityName(office.sdenumire_Localitate, county.data) : null;
  const caen = general.cod_CAEN.trim();
  const details: OrganizationDetails | null =
    name && county.success && locality
      ? {
          cui: general.cui,
          name,
          legalForm: anafLegalForm(name, standing),
          caenCode: /^\d{1,4}$/u.test(caen) ? caen.padStart(4, '0') : null,
          countyCode: county.data,
          locality,
          // The details (block, staircase, flat, room) are left out, as from the trade register's
          // file: a firm's seat is often someone's home.
          addressLine: addressLine([office.sdenumire_Strada, office.snumar_Strada]),
        }
      : null;
  return {
    cui: general.cui,
    details,
    exclusion,
    phone: exclusion ? null : anafPhone(general.telefon, isRegisteredCompany(standing)),
    registeredOn: isDate(general.data_inregistrare.trim())
      ? general.data_inregistrare.trim()
      : null,
  };
}

export function readAnafResponse(payload: unknown) {
  const parsed = anafResponseSchema.parse(payload);
  const records: AnafRecord[] = [];
  for (const item of parsed.found) {
    const entry = anafEntrySchema.safeParse(item);
    if (entry.success) records.push(readAnafEntry(entry.data));
  }
  return records;
}

export interface AnafLookup {
  (cuis: readonly string[]): Promise<Map<string, AnafRecord>>;
}

export function createAnafLookup(
  http: HttpClient,
  options: { today: string; pauseMs?: number; log?: (line: string) => void }
): AnafLookup {
  const pauseMs = options.pauseMs ?? anafPauseMs;
  return async (cuis) => {
    const unique = [...new Set(cuis)];
    const found = new Map<string, AnafRecord>();
    for (let start = 0; start < unique.length; start += anafBatchSize) {
      if (start > 0) await sleep(pauseMs);
      const batch = unique.slice(start, start + anafBatchSize);
      const payload = await http.json(anafLookupUrl, {
        method: 'POST',
        body: JSON.stringify(batch.map((cui) => ({ cui: Number(cui), data: options.today }))),
      });
      for (const record of readAnafResponse(payload)) found.set(record.cui, record);
      if ((start / anafBatchSize) % 20 === 19)
        options.log?.(`ANAF: ${start + batch.length} of ${unique.length} looked up`);
    }
    return found;
  };
}
