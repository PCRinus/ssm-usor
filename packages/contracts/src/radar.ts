import { z } from 'zod';

import { countyCodes, countyCodeSchema, nullableCountyCodeSchema } from './counties';
import { defaultPageSize, listSearchSchema, maxPageSize, pageSchema } from './list';

// ADR 049. The kinds and sources are the database's checks on radar_signals.
export const radarSignalKinds = ['angajeaza', 'firma_noua', 'crestere', 'achizitie'] as const;
export const radarSignalKindSchema = z.enum(radarSignalKinds);
export type RadarSignalKind = z.infer<typeof radarSignalKindSchema>;

export const radarSignalSources = ['anofm', 'onrc', 'mf', 'seap'] as const;
export const radarSignalSourceSchema = z.enum(radarSignalSources);

export const radarContactSources = ['overture', 'onrc', 'anaf', 'institutii_publice'] as const;
export const radarContactSourceSchema = z.enum(radarContactSources);

export const radarPositionPrecisions = ['exact', 'locality'] as const;
export const radarPositionPrecisionSchema = z.enum(radarPositionPrecisions);

const isoDate = z.iso.date();

export const radarHiringFactsSchema = z.object({
  occupation: z.string(),
  openPositions: z.int().min(0),
  workLocality: z.string().nullable(),
  workCountyCode: nullableCountyCodeSchema,
  offerId: z.int(),
  // What tells a new or small employer from an established one (ADR 049); missing on offers the
  // import has not looked up. `employees` is from the last balance sheet, of `employeesYear`.
  employees: z.int().min(0).nullable().optional(),
  employeesYear: z.int().nullable().optional(),
  registeredOn: isoDate.nullable().optional(),
  // Of the registered office; another county than workCountyCode means a new site.
  registeredCountyCode: nullableCountyCodeSchema.optional(),
});

export const radarNewFirmFactsSchema = z.object({
  registeredOn: isoDate,
  caenCode: z.string().nullable(),
});

export const radarGrowthFactsSchema = z.object({
  yearFrom: z.int(),
  employeesFrom: z.int().min(0),
  yearTo: z.int(),
  employeesTo: z.int().min(0),
});

export const radarPurchaseFactsSchema = z.object({
  domain: z.enum(['ssm', 'su']),
  cpvCode: z.string(),
  title: z.string(),
  valueRon: z.number().nullable(),
});

const signalBase = {
  happenedOn: isoDate,
  // 2 when the import found what makes the signal likely to need a provider now (for a job offer:
  // first employees, a young small firm or a new site; for growth, from a written 0), else 1. A job
  // offer or a growth is listed only at 2.
  strength: z.union([z.literal(1), z.literal(2)]),
  source: radarSignalSourceSchema,
  sourceUrl: z.string().nullable(),
};

export const radarSignalSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('angajeaza'), facts: radarHiringFactsSchema, ...signalBase }),
  z.object({ kind: z.literal('firma_noua'), facts: radarNewFirmFactsSchema, ...signalBase }),
  z.object({ kind: z.literal('crestere'), facts: radarGrowthFactsSchema, ...signalBase }),
  z.object({ kind: z.literal('achizitie'), facts: radarPurchaseFactsSchema, ...signalBase }),
]);

export type RadarSignal = z.infer<typeof radarSignalSchema>;

const coordinates = {
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
};

export const radarOfficeSchema = z.object(coordinates);

export const radarItemSchema = z.object({
  cui: z.string(),
  name: z.string(),
  // As the source writes it (SRL, SA, ...), or 'institutie_publica'.
  legalForm: z.string().nullable(),
  // Of the seat, or of the work site when only a job offer there puts the organisation in the
  // zone; position and distanceKm follow it. countyCode stays the seat's.
  locality: z.string(),
  countyCode: countyCodeSchema,
  addressLine: z.string().nullable(),
  position: z.object({ ...coordinates, precision: radarPositionPrecisionSchema }).nullable(),
  // From the zone's office; null without an office or a position.
  distanceKm: z.number().min(0).nullable(),
  contacts: z.object({
    phone: z.string().nullable(),
    phoneSource: radarContactSourceSchema.nullable(),
    email: z.string().nullable(),
    emailSource: radarContactSourceSchema.nullable(),
    website: z.string().nullable(),
    websiteSource: radarContactSourceSchema.nullable(),
  }),
  // The live signals of the kinds asked for that put it in the zone: those at the row's place
  // first, then the strongest, then the newest.
  signals: z.array(radarSignalSchema),
  latestSignalOn: isoDate,
  // A signal of it was first seen after `newSince`.
  isNew: z.boolean(),
  // The organization's client or offer with this CUI; an archived one does not count.
  existing: z.object({ stage: z.enum(['lead', 'client']), clientId: z.uuid() }).nullable(),
  dismissedAt: z.iso.datetime({ offset: true }).nullable(),
});

export type RadarItem = z.infer<typeof radarItemSchema>;

export const radarPointSchema = z.object({
  cui: z.string(),
  ...coordinates,
  precision: radarPositionPrecisionSchema,
  // Of its newest signal.
  kind: radarSignalKindSchema,
});

export type RadarPoint = z.infer<typeof radarPointSchema>;

export const radarMaxPoints = 2000;

export const radarSettingsSchema = z.object({
  // Empty only while the organization has no county of its own and no zone was saved.
  countyCodes: z.array(countyCodeSchema).max(countyCodes.length),
  office: radarOfficeSchema.nullable(),
  disabledKinds: z.array(radarSignalKindSchema),
});

export type RadarSettings = z.infer<typeof radarSettingsSchema>;

export const saveRadarSettingsRequestSchema = z.object({
  countyCodes: z
    .array(countyCodeSchema)
    .min(1)
    .max(countyCodes.length)
    .refine((codes) => new Set(codes).size === codes.length, 'Each county once.'),
  office: radarOfficeSchema.nullable(),
  disabledKinds: z
    .array(radarSignalKindSchema)
    .refine((kinds) => new Set(kinds).size === kinds.length, 'Each kind once.'),
});

export type SaveRadarSettingsRequest = z.infer<typeof saveRadarSettingsRequestSchema>;

export const radarMinKm = 10;
export const radarMaxPage = 10_000;
export const radarMaxKm = 100;

export const listRadarQuerySchema = z.object({
  // A comma-separated list; without it, every kind the zone has on.
  kinds: z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((kind) => kind.trim())
        .filter(Boolean)
    )
    .pipe(z.array(radarSignalKindSchema))
    .optional(),
  maxKm: z.coerce.number().min(radarMinKm).max(radarMaxKm).optional(),
  q: listSearchSchema.optional(),
  dismissed: z.enum(['true', 'false']).default('false'),
  // The `newSince` of the visit's first page, sent back with every later page and filter, so that
  // what is new does not change while the owner looks; without it, the last recorded visit.
  since: z.iso.datetime({ offset: true }).optional(),
  page: z.coerce.number().int().min(1).max(radarMaxPage).default(1),
  pageSize: z.coerce.number().int().min(1).max(maxPageSize).default(defaultPageSize),
});

export type ListRadarQuery = z.infer<typeof listRadarQuerySchema>;

export const radarListResponseSchema = pageSchema(radarItemSchema).extend({
  // Every result of the filters with a position, not only the page's, up to radarMaxPoints.
  points: z.array(radarPointSchema),
  settings: radarSettingsSchema,
  // `since` when given, else the last visit recorded; null on the first visit.
  newSince: z.iso.datetime({ offset: true }).nullable(),
});

export type RadarListResponse = z.infer<typeof radarListResponseSchema>;

export const radarCuiParamsSchema = z.object({
  cui: z.string().regex(/^[1-9][0-9]{1,9}$/),
});

export const radarOfferResponseSchema = z.object({ clientId: z.uuid() });

export type RadarOfferResponse = z.infer<typeof radarOfferResponseSchema>;

// The `reason` of the 403 every Radar route answers on a plan without offers.
export const radarNotInPlanReason = 'radar_not_in_plan';
