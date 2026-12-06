import type { RouteHandler } from '@hono/zod-openapi';
import {
  clientConflictReasons,
  clientSearchTerms,
  countyCodeSchema,
  createClientRequestSchema,
  foldText,
  type RadarItem,
  radarItemSchema,
  radarMaxPoints,
  radarPointSchema,
  type RadarSettings,
  radarSignalKinds,
  radarSignalSchema,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';
import { z } from 'zod';

import { createAdminClient } from '../../lib/admin-db';
import { createDataClient, type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { insertClient } from '../clients/records';
import type {
  dismissRadarOrganizationRoute,
  getRadarSettingsRoute,
  listRadarRoute,
  offerRadarOrganizationRoute,
  recordRadarVisitRoute,
  saveRadarSettingsRoute,
  undismissRadarOrganizationRoute,
} from './routes';

type AdminClient = ReturnType<typeof createAdminClient>;

const settingsColumns = 'county_codes, office_lat, office_lon, disabled_kinds, last_visit_at';

// What ANAF and onboarding write before the locality's own name.
const localityPrefixes =
  /^(municipiul|municipiu|mun|orasul|oras|ors|comuna|com|satul|sat|sectorul|sector)\s+/;

async function localityCentre(
  admin: AdminClient,
  countyCode: string,
  locality: string
): Promise<RadarSettings['office']> {
  const key = foldText(locality);
  const keys = [...new Set([key, key.replace(localityPrefixes, '')])];
  const { data, error } = await admin
    .from('radar_localities')
    .select('name_key, lat, lon')
    .eq('county_code', countyCode)
    .in('name_key', keys);
  if (error) throw fromDatabaseError(error, 'radar locality');
  const found = keys.map((each) => data.find((row) => row.name_key === each)).find(Boolean);
  return found ? { lat: found.lat, lon: found.lon } : null;
}

async function defaultSettings(c: Context<ApiEnv>, db: DataClient): Promise<RadarSettings> {
  const { data, error } = await db
    .from('organizations')
    .select('county_code, locality')
    .eq('id', c.get('membership').organizationId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'radar organization');
  const county = countyCodeSchema.safeParse(data?.county_code);
  if (!county.success) return { countyCodes: [], office: null, disabledKinds: [] };
  const office = data?.locality
    ? await localityCentre(createAdminClient(c), county.data, data.locality)
    : null;
  return { countyCodes: [county.data], office, disabledKinds: [] };
}

type SettingsRow = {
  county_codes: string[];
  office_lat: number | null;
  office_lon: number | null;
  disabled_kinds: string[];
};

function toSettings(row: SettingsRow): RadarSettings {
  return {
    // The database checks both lists against the same values.
    countyCodes: row.county_codes as RadarSettings['countyCodes'],
    office:
      row.office_lat !== null && row.office_lon !== null
        ? { lat: row.office_lat, lon: row.office_lon }
        : null,
    disabledKinds: row.disabled_kinds as RadarSettings['disabledKinds'],
  };
}

async function loadSettings(c: Context<ApiEnv>, db: DataClient) {
  const { data, error } = await db
    .from('radar_settings')
    .select(settingsColumns)
    .eq('organization_id', c.get('membership').organizationId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'radar settings');
  return data
    ? { settings: toSettings(data), lastVisitAt: data.last_visit_at }
    : { settings: await defaultSettings(c, db), lastVisitAt: null };
}

const nullableNumber = z.number().nullable();
const nullableText = z.string().nullable();

const resultItemSchema = z.object({
  cui: z.string(),
  name: z.string(),
  legal_form: nullableText,
  locality: z.string(),
  county_code: countyCodeSchema,
  address_line: nullableText,
  lat: nullableNumber,
  lon: nullableNumber,
  position_precision: z.enum(['exact', 'locality']).nullable(),
  phone: nullableText,
  phone_source: nullableText,
  email: nullableText,
  email_source: nullableText,
  website: nullableText,
  website_source: nullableText,
  latest_signal_on: z.string(),
  newest_first_seen_at: z.string(),
  distance_km: nullableNumber,
  dismissed_at: nullableText,
  existing: z.object({ client_id: z.uuid(), stage: z.enum(['lead', 'client']) }).nullable(),
  signals: z.array(
    z.object({
      kind: z.string(),
      happened_on: z.string(),
      facts: z.unknown(),
      source: z.string(),
      source_url: nullableText,
    })
  ),
});

const resultSchema = z.object({
  total: z.int(),
  points: z.array(radarPointSchema),
  items: z.array(resultItemSchema),
});

const contactSource = (value: string | null) =>
  radarItemSchema.shape.contacts.shape.phoneSource.catch(null).parse(value);

// A signal whose facts the import wrote in another shape is left out rather than failing the page.
function signalsOf(row: z.infer<typeof resultItemSchema>) {
  return row.signals.flatMap((signal) => {
    const parsed = radarSignalSchema.safeParse({
      kind: signal.kind,
      happenedOn: signal.happened_on,
      facts: signal.facts,
      source: signal.source,
      sourceUrl: signal.source_url,
    });
    if (!parsed.success) console.error(`Radar signal of kind ${signal.kind} left out: bad facts`);
    return parsed.success ? [parsed.data] : [];
  });
}

const timestamp = (value: string) => new Date(value).getTime();

function toItem(row: z.infer<typeof resultItemSchema>, newSince: string | null): RadarItem {
  return {
    cui: row.cui,
    name: row.name,
    legalForm: row.legal_form,
    locality: row.locality,
    countyCode: row.county_code,
    addressLine: row.address_line,
    position:
      row.lat !== null && row.lon !== null && row.position_precision
        ? { lat: row.lat, lon: row.lon, precision: row.position_precision }
        : null,
    distanceKm: row.distance_km === null ? null : Math.round(row.distance_km * 10) / 10,
    contacts: {
      phone: row.phone,
      phoneSource: contactSource(row.phone_source),
      email: row.email,
      emailSource: contactSource(row.email_source),
      website: row.website,
      websiteSource: contactSource(row.website_source),
    },
    signals: signalsOf(row),
    latestSignalOn: row.latest_signal_on,
    isNew: newSince !== null && timestamp(row.newest_first_seen_at) > timestamp(newSince),
    existing: row.existing ? { stage: row.existing.stage, clientId: row.existing.client_id } : null,
    dismissedAt: row.dismissed_at && new Date(row.dismissed_at).toISOString(),
  };
}

export const listRadar: RouteHandler<typeof listRadarRoute, ApiEnv> = async (c) => {
  const query = c.req.valid('query');
  const db = createDataClient(c);
  const { settings, lastVisitAt } = await loadSettings(c, db);
  const newSince = lastVisitAt && new Date(lastVisitAt).toISOString();
  const kinds = (query.kinds ?? radarSignalKinds).filter(
    (kind) => !settings.disabledKinds.includes(kind)
  );
  const empty = { items: [], total: 0, page: query.page, pageSize: query.pageSize, points: [] };
  if (settings.countyCodes.length === 0 || kinds.length === 0) {
    return c.json({ ...empty, settings, newSince }, 200);
  }
  const { data, error } = await createAdminClient(c).rpc('radar_results', {
    p_organization_id: c.get('membership').organizationId,
    p_county_codes: settings.countyCodes,
    p_kinds: [...new Set(kinds)],
    p_terms: query.q ? clientSearchTerms(query.q) : [],
    p_dismissed: query.dismissed === 'true',
    p_offset: (query.page - 1) * query.pageSize,
    p_limit: query.pageSize,
    ...(settings.office
      ? {
          p_office_lat: settings.office.lat,
          p_office_lon: settings.office.lon,
          ...(query.maxKm === undefined ? {} : { p_max_km: query.maxKm }),
        }
      : {}),
  });
  if (error) throw fromDatabaseError(error, 'radar results');
  const result = resultSchema.parse(data);
  return c.json(
    {
      items: result.items.map((row) => toItem(row, newSince)),
      total: result.total,
      page: query.page,
      pageSize: query.pageSize,
      points: result.points.slice(0, radarMaxPoints),
      settings,
      newSince,
    },
    200
  );
};

export const getRadarSettings: RouteHandler<typeof getRadarSettingsRoute, ApiEnv> = async (c) => {
  const { settings } = await loadSettings(c, createDataClient(c));
  return c.json(settings, 200);
};

export const saveRadarSettings: RouteHandler<typeof saveRadarSettingsRoute, ApiEnv> = async (c) => {
  const body = c.req.valid('json');
  const { data, error } = await createDataClient(c)
    .from('radar_settings')
    .upsert(
      {
        organization_id: c.get('membership').organizationId,
        county_codes: body.countyCodes,
        office_lat: body.office?.lat ?? null,
        office_lon: body.office?.lon ?? null,
        disabled_kinds: body.disabledKinds,
        updated_by: c.get('user').id,
      },
      { onConflict: 'organization_id' }
    )
    .select(settingsColumns)
    .single();
  if (error) throw fromDatabaseError(error, 'save radar settings');
  return c.json(toSettings(data), 200);
};

export const recordRadarVisit: RouteHandler<typeof recordRadarVisitRoute, ApiEnv> = async (c) => {
  const db = createDataClient(c);
  const organizationId = c.get('membership').organizationId;
  const visitedAt = new Date().toISOString();
  const updated = await db
    .from('radar_settings')
    .update({ last_visit_at: visitedAt })
    .eq('organization_id', organizationId)
    .select('organization_id');
  if (updated.error) throw fromDatabaseError(updated.error, 'radar visit');
  if (updated.data.length > 0) return c.body(null, 204);
  const settings = await defaultSettings(c, db);
  // Nothing to keep the visit against until the organization has a county or saves a zone.
  if (settings.countyCodes.length === 0) return c.body(null, 204);
  const inserted = await db.from('radar_settings').upsert(
    {
      organization_id: organizationId,
      county_codes: settings.countyCodes,
      office_lat: settings.office?.lat ?? null,
      office_lon: settings.office?.lon ?? null,
      disabled_kinds: settings.disabledKinds,
      last_visit_at: visitedAt,
    },
    { onConflict: 'organization_id', ignoreDuplicates: true }
  );
  if (inserted.error) throw fromDatabaseError(inserted.error, 'radar visit');
  return c.body(null, 204);
};

export const dismissRadarOrganization: RouteHandler<
  typeof dismissRadarOrganizationRoute,
  ApiEnv
> = async (c) => {
  const { cui } = c.req.valid('param');
  const { error } = await createDataClient(c)
    .from('radar_dismissals')
    .upsert(
      {
        organization_id: c.get('membership').organizationId,
        cui,
        dismissed_by: c.get('user').id,
      },
      { onConflict: 'organization_id,cui', ignoreDuplicates: true }
    );
  if (error) throw fromDatabaseError(error, 'dismiss radar organization');
  return c.body(null, 204);
};

export const undismissRadarOrganization: RouteHandler<
  typeof undismissRadarOrganizationRoute,
  ApiEnv
> = async (c) => {
  const { cui } = c.req.valid('param');
  const { error } = await createDataClient(c)
    .from('radar_dismissals')
    .delete()
    .eq('organization_id', c.get('membership').organizationId)
    .eq('cui', cui);
  if (error) throw fromDatabaseError(error, 'undismiss radar organization');
  return c.body(null, 204);
};

async function takenBy(db: DataClient, cui: string) {
  const { data, error } = await db
    .from('clients')
    .select('id, stage, archived_at')
    .eq('cui', cui)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'radar offer holder');
  if (!data) return null;
  const reason = data.archived_at
    ? clientConflictReasons.cuiTakenByArchived
    : data.stage === 'lead'
      ? clientConflictReasons.cuiTakenByLead
      : clientConflictReasons.cuiTaken;
  return new ApiError(
    'conflict',
    'The organization already has a client or an offer with this CUI.',
    undefined,
    reason,
    undefined,
    { clientId: data.id }
  );
}

const fitting = <Schema extends z.ZodType>(schema: Schema, value: unknown) => {
  const parsed = schema.safeParse(value);
  return parsed.success ? (parsed.data as z.output<Schema>) : null;
};

export const offerRadarOrganization: RouteHandler<
  typeof offerRadarOrganizationRoute,
  ApiEnv
> = async (c) => {
  const { cui } = c.req.valid('param');
  const { data: organization, error } = await createAdminClient(c)
    .from('radar_organizations')
    .select('cui, name, caen_code, county_code, locality, address_line, phone, email')
    .eq('cui', cui)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'radar organization');
  if (!organization) throw new ApiError('not_found', 'Radar knows no organisation with this CUI.');

  const db = createDataClient(c);
  const holder = await takenBy(db, cui);
  if (holder) throw holder;

  const fields = createClientRequestSchema.shape;
  const body = createClientRequestSchema.safeParse({
    legalName: organization.name.slice(0, 200).trim(),
    cui: organization.cui,
    caenCode: fitting(fields.caenCode, organization.caen_code),
    countyCode: fitting(fields.countyCode, organization.county_code),
    locality: fitting(fields.locality, organization.locality),
    addressLine: fitting(fields.addressLine, organization.address_line),
    contactPhone: fitting(fields.contactPhone, organization.phone),
    contactEmail: fitting(fields.contactEmail, organization.email),
    stage: 'lead',
  });
  if (!body.success) {
    throw new ApiError('unprocessable', "The organisation's name or CUI does not fit an offer.");
  }
  try {
    const client = await insertClient(c, body.data);
    return c.json({ clientId: client.id }, 201);
  } catch (thrown) {
    if (thrown instanceof ApiError && thrown.code === 'conflict') {
      throw (await takenBy(db, cui)) ?? thrown;
    }
    throw thrown;
  }
};
