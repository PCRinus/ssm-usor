import { countyCodeSchema } from '@ssm-usor/contracts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import type { Database, Json } from '../../../apps/api/src/database.types';
import { sweepBefore } from './dates';
import { type EmployerHeadcount, employerHeadcount, type RadarStore } from './store';
import {
  type Contact,
  contactSources,
  type Locality,
  type Organization,
  type Signal,
  type SignalSource,
} from './types';

type Tables = Database['public']['Tables'];
export type OrganizationRow = Tables['radar_organizations']['Insert'];
export type SignalRow = Tables['radar_signals']['Insert'];
export type LocalityRow = Tables['radar_localities']['Insert'];

const organizationColumns =
  'cui,name,legal_form,caen_code,county_code,locality,address_line,lat,lon,position_precision,website,website_source,phone,phone_source,email,email_source,updated_at';

const contactSource = z.enum(contactSources).nullable();

const organizationRowSchema = z.object({
  cui: z.string(),
  name: z.string(),
  legal_form: z.string().nullable(),
  caen_code: z.string().nullable(),
  county_code: countyCodeSchema,
  locality: z.string(),
  address_line: z.string().nullable(),
  lat: z.number().nullable(),
  lon: z.number().nullable(),
  position_precision: z.enum(['exact', 'locality']).nullable(),
  website: z.string().nullable(),
  website_source: contactSource,
  phone: z.string().nullable(),
  phone_source: contactSource,
  email: z.string().nullable(),
  email_source: contactSource,
  updated_at: z.string(),
});

const contact = (value: string | null, source: Contact['source'] | null): Contact | null =>
  value && source ? { value, source } : null;

export function organizationFromRow(row: unknown): Organization {
  const parsed = organizationRowSchema.parse(row);
  return {
    cui: parsed.cui,
    name: parsed.name,
    legalForm: parsed.legal_form,
    caenCode: parsed.caen_code,
    countyCode: parsed.county_code,
    locality: parsed.locality,
    addressLine: parsed.address_line,
    phone: contact(parsed.phone, parsed.phone_source),
    email: contact(parsed.email, parsed.email_source),
    website: contact(parsed.website, parsed.website_source),
    position:
      parsed.lat !== null && parsed.lon !== null && parsed.position_precision
        ? { lat: parsed.lat, lon: parsed.lon, precision: parsed.position_precision }
        : null,
  };
}

export function organizationRow(organization: Organization, now: string): OrganizationRow {
  return {
    cui: organization.cui,
    name: organization.name.trim(),
    legal_form: organization.legalForm,
    caen_code: organization.caenCode,
    county_code: organization.countyCode,
    locality: organization.locality.trim(),
    address_line: organization.addressLine,
    lat: organization.position?.lat ?? null,
    lon: organization.position?.lon ?? null,
    position_precision: organization.position?.precision ?? null,
    website: organization.website?.value ?? null,
    website_source: organization.website?.source ?? null,
    phone: organization.phone?.value ?? null,
    phone_source: organization.phone?.source ?? null,
    email: organization.email?.value ?? null,
    email_source: organization.email?.source ?? null,
    updated_at: now,
  };
}

// first_seen_at is never sent: the database sets it once, and "new since the last visit" reads it.
export function signalRow(signal: Signal, now: string): SignalRow {
  return {
    cui: signal.cui,
    kind: signal.kind,
    strength: signal.strength,
    happened_on: signal.happenedOn,
    expires_on: signal.expiresOn,
    facts: { ...signal.facts } satisfies Json,
    source: signal.source,
    source_ref: signal.sourceRef,
    source_url: signal.sourceUrl,
    last_seen_at: now,
  };
}

export const localityRow = (locality: Locality): LocalityRow => ({
  county_code: locality.countyCode,
  name: locality.name,
  name_key: locality.nameKey,
  lat: locality.lat,
  lon: locality.lon,
});

const localityRowSchema = z.object({
  county_code: countyCodeSchema,
  name: z.string(),
  name_key: z.string(),
  lat: z.number(),
  lon: z.number(),
});

const pageSize = 1000;
const writeBatch = 500;
const keyBatch = 200;

function chunks<T>(items: readonly T[], size: number) {
  const result: T[][] = [];
  for (let start = 0; start < items.length; start += size)
    result.push(items.slice(start, start + size));
  return result;
}

type Client = SupabaseClient<Database>;

const fail = (what: string, error: { message: string } | null) => {
  if (error) throw new Error(`${what}: ${error.message}`);
};

async function readAll<T>(
  what: string,
  page: (
    from: number,
    to: number
  ) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
  parse: (row: unknown) => T
) {
  const rows: T[] = [];
  // A project's max_rows may cut a page shorter than asked, so only an empty page ends the read:
  // stopping early would make the sweep delete organisations whose signals were never read.
  for (let from = 0; ;) {
    const { data, error } = await page(from, from + pageSize - 1);
    fail(what, error);
    if (!data?.length) return rows;
    for (const row of data) rows.push(parse(row));
    from += data.length;
  }
}

export function createSupabaseStore(
  client: Client,
  now: () => string = () => new Date().toISOString()
): RadarStore {
  return {
    async organizations(cuis) {
      const found = new Map<string, Organization>();
      for (const batch of chunks([...new Set(cuis)], keyBatch)) {
        const { data, error } = await client
          .from('radar_organizations')
          .select(organizationColumns)
          .in('cui', batch);
        fail('Reading organisations', error);
        for (const row of data ?? []) {
          const organization = organizationFromRow(row);
          found.set(organization.cui, organization);
        }
      }
      return found;
    },

    allOrganizations: () =>
      readAll(
        'Reading organisations',
        (from, to) =>
          client
            .from('radar_organizations')
            .select(organizationColumns)
            .order('cui')
            .range(from, to),
        organizationFromRow
      ),

    async staleOrganizations(limit) {
      const { data, error } = await client
        .from('radar_organizations')
        .select(organizationColumns)
        .order('updated_at', { ascending: true })
        .limit(limit);
      fail('Reading organisations', error);
      return (data ?? []).map(organizationFromRow);
    },

    async saveOrganizations(organizations) {
      const at = now();
      for (const batch of chunks(organizations, writeBatch)) {
        const { error } = await client.from('radar_organizations').upsert(
          batch.map((organization) => organizationRow(organization, at)),
          { onConflict: 'cui' }
        );
        fail('Saving organisations', error);
      }
    },

    async deleteOrganizations(cuis) {
      for (const batch of chunks(cuis, keyBatch)) {
        const { error } = await client.from('radar_organizations').delete().in('cui', batch);
        fail('Deleting organisations', error);
      }
    },

    async saveSignals(signals) {
      const at = now();
      for (const batch of chunks(signals, writeBatch)) {
        const { error } = await client.from('radar_signals').upsert(
          batch.map((signal) => signalRow(signal, at)),
          { onConflict: 'source,source_ref' }
        );
        fail('Saving signals', error);
      }
    },

    async dropUnseenSignals(source: SignalSource, seen) {
      const stored = await readAll(
        'Reading signals',
        (from, to) =>
          client
            .from('radar_signals')
            .select('id,source_ref')
            .eq('source', source)
            .order('id')
            .range(from, to),
        (row) => z.object({ id: z.string(), source_ref: z.string() }).parse(row)
      );
      const unseen = stored.filter((row) => !seen.has(row.source_ref)).map((row) => row.id);
      for (const batch of chunks(unseen, keyBatch)) {
        const { error } = await client.from('radar_signals').delete().in('id', batch);
        fail('Dropping signals', error);
      }
      return unseen.length;
    },

    async employerHeadcounts(cuis) {
      const found = new Map<string, EmployerHeadcount>();
      for (const batch of chunks([...new Set(cuis)], keyBatch)) {
        const stored = await readAll(
          'Reading job offers',
          (from, to) =>
            client
              .from('radar_signals')
              .select('id,cui,facts')
              .eq('kind', 'angajeaza')
              .in('cui', batch)
              .order('id')
              .range(from, to),
          (row) => z.object({ cui: z.string(), facts: z.unknown() }).parse(row)
        );
        for (const row of stored) {
          const headcount = employerHeadcount(row.facts);
          const current = found.get(row.cui);
          if (headcount && (!current || headcount.employeesYear > current.employeesYear))
            found.set(row.cui, headcount);
        }
      }
      return found;
    },

    localities: () =>
      readAll(
        'Reading localities',
        (from, to) =>
          client
            .from('radar_localities')
            .select('county_code,name,name_key,lat,lon')
            .order('county_code')
            .order('name_key')
            .range(from, to),
        (row): Locality => {
          const parsed = localityRowSchema.parse(row);
          return {
            countyCode: parsed.county_code,
            name: parsed.name,
            nameKey: parsed.name_key,
            lat: parsed.lat,
            lon: parsed.lon,
          };
        }
      ),

    async saveLocalities(localities) {
      for (const batch of chunks(localities, writeBatch)) {
        const { error } = await client
          .from('radar_localities')
          .upsert(batch.map(localityRow), { onConflict: 'county_code,name_key' });
        fail('Saving localities', error);
      }
    },

    // Without a database function for it, the organisations left with no signal are found here. The
    // reads are not one snapshot and another run may be saving an organisation before its signals,
    // so each candidate is checked again and only one untouched for an hour is deleted.
    async sweep(today) {
      const untouchedSince = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { error, count } = await client
        .from('radar_signals')
        .delete({ count: 'exact' })
        .lt('expires_on', sweepBefore(today));
      fail('Sweeping signals', error);
      const withSignals = new Set(
        await readAll(
          'Reading signals',
          (from, to) => client.from('radar_signals').select('cui').order('id').range(from, to),
          (row) => z.object({ cui: z.string() }).parse(row).cui
        )
      );
      const all = await readAll(
        'Reading organisations',
        (from, to) => client.from('radar_organizations').select('cui').order('cui').range(from, to),
        (row) => z.object({ cui: z.string() }).parse(row).cui
      );
      const candidates = all.filter((cui) => !withSignals.has(cui));
      let organizations = 0;
      for (const batch of chunks(candidates, keyBatch)) {
        const { data, error: checkError } = await client
          .from('radar_signals')
          .select('cui')
          .in('cui', batch);
        fail('Checking organisations', checkError);
        const signalled = new Set((data ?? []).map((row) => row.cui));
        const orphans = batch.filter((cui) => !signalled.has(cui));
        if (orphans.length === 0) continue;
        const { error: deleteError, count: deleted } = await client
          .from('radar_organizations')
          .delete({ count: 'exact' })
          .in('cui', orphans)
          .lt('updated_at', untouchedSince);
        fail('Sweeping organisations', deleteError);
        organizations += deleted ?? 0;
      }
      return { signals: count ?? 0, organizations };
    },
  };
}

export function connectSupabase(url: string, secretKey: string) {
  return createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
