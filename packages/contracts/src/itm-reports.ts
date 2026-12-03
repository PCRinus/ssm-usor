import { z } from 'zod';

import { type CountyCode, nullableCountyCodeSchema } from './counties';
import { somethingSent } from './partial-update';
import { addCalendarDays, romanianCalendarDay } from './working-days';

// The semi-annual activity report to the ITM (ADR 051, H.G. 1425/2006 art. 34 and anexa nr. 10).

const itmReportHalfSchema = z.union([z.literal(1), z.literal(2)]);

export const itmReportSemesterSchema = z
  .object({
    year: z.int().min(2000).max(2100),
    half: itmReportHalfSchema,
  })
  .meta({ id: 'ItmReportSemester' });

export type ItmReportSemester = z.infer<typeof itmReportSemesterSchema>;

export const itmReportSemesterParamsSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  half: z.coerce.number().pipe(itmReportHalfSchema),
});

/** The semester's first and last day, both included, as dates of the Romanian calendar. */
export function semesterDays({ year, half }: ItmReportSemester): {
  firstDay: string;
  lastDay: string;
} {
  return half === 1
    ? { firstDay: `${year}-01-01`, lastDay: `${year}-06-30` }
    : { firstDay: `${year}-07-01`, lastDay: `${year}-12-31` };
}

const romanianHourFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Bucharest',
  hour: '2-digit',
  hourCycle: 'h23',
});

/** The instant a Romanian day starts. Romania changes the clock at 03:00 or 04:00, never at midnight. */
export function romanianDayStart(day: string): string {
  const utcMidnight = Date.parse(`${day}T00:00:00Z`);
  for (const offsetHours of [3, 2]) {
    const moment = new Date(utcMidnight - offsetHours * 3_600_000);
    if (romanianCalendarDay(moment) === day && romanianHourFormat.format(moment) === '00') {
      return moment.toISOString();
    }
  }
  throw new Error(`No Romanian midnight found for ${day}.`);
}

/**
 * The semester as instants, `from` included and `to` excluded, for timestamps: an event or an
 * issue falls in the semester of its Romanian day.
 */
export function semesterInstants(semester: ItmReportSemester): { from: string; to: string } {
  const { firstDay, lastDay } = semesterDays(semester);
  return {
    from: romanianDayStart(firstDay),
    to: romanianDayStart(addCalendarDays(lastDay, 1)),
  };
}

function semesterOfDay(day: string): ItmReportSemester {
  return { year: Number(day.slice(0, 4)), half: Number(day.slice(5, 7)) <= 6 ? 1 : 2 };
}

function previousSemester({ year, half }: ItmReportSemester): ItmReportSemester {
  return half === 2 ? { year, half: 1 } : { year: year - 1, half: 2 };
}

/** The latest semester that has ended on `today`, a Romanian date: the one the reminder is about. */
export function latestEndedSemester(today: string): ItmReportSemester {
  return previousSemester(semesterOfDay(today));
}

/** H.G. 1425/2006 art. 34 (2): within 15 days after the semester, so 15 July or 15 January. */
export function itmReportDeadline({ year, half }: ItmReportSemester): string {
  return half === 1 ? `${year}-07-15` : `${year + 1}-01-15`;
}

export function semesterHasEnded(semester: ItmReportSemester, today: string): boolean {
  return today > semesterDays(semester).lastDay;
}

export const itmReportFormats = ['standard', 'timis', 'bihor', 'caras_severin', 'brasov'] as const;

const itmReportFormatSchema = z.enum(itmReportFormats).meta({ id: 'ItmReportFormat' });

export type ItmReportFormat = z.infer<typeof itmReportFormatSchema>;

const countyFormats: Partial<Record<CountyCode, ItmReportFormat>> = {
  TM: 'timis',
  BH: 'bihor',
  IS: 'bihor',
  NT: 'bihor',
  CS: 'caras_severin',
  BV: 'brasov',
  CV: 'brasov',
};

export function defaultItmReportFormat(countyCode: CountyCode | null): ItmReportFormat {
  return (countyCode && countyFormats[countyCode]) ?? 'standard';
}

/** The default, and the standard beside it (ADR 051). */
export function offeredItmReportFormats(countyCode: CountyCode | null): ItmReportFormat[] {
  return [...new Set<ItmReportFormat>([defaultItmReportFormat(countyCode), 'standard'])];
}

/**
 * How a format fills the cells the formats disagree on. `marks`: null writes the counts of cols. 6
 * and 7 and sums them in the TOTAL row; otherwise `yes` goes under Da or `no` under Nu, and those
 * TOTAL cells stay out. `beneficiary`: the client's name, or its name and registered office.
 * `cause`, col. 13: `text`, the causes chosen in the FIAMs; `code`, their codes as the FIAM's
 * box 23 letters them (a.01); `textForOneEvent`, the text for a client with one event and nothing
 * for several, where the ITM asks for the research reports' numbers, which the app does not keep.
 */
export const itmReportFormatRules: Record<
  ItmReportFormat,
  {
    file: 'docx' | 'xlsx';
    marks: { yes: string; no: string } | null;
    beneficiary: 'name' | 'nameAndOffice';
    cause: 'text' | 'code' | 'textForOneEvent';
  }
> = {
  standard: { file: 'docx', marks: { yes: 'X', no: 'X' }, beneficiary: 'name', cause: 'text' },
  timis: { file: 'xlsx', marks: null, beneficiary: 'name', cause: 'text' },
  bihor: { file: 'xlsx', marks: null, beneficiary: 'name', cause: 'textForOneEvent' },
  caras_severin: {
    file: 'docx',
    marks: { yes: 'DA', no: 'NU' },
    beneficiary: 'nameAndOffice',
    cause: 'code',
  },
  brasov: { file: 'docx', marks: { yes: 'X', no: 'X' }, beneficiary: 'name', cause: 'text' },
};

export function itmReportEventMarks(
  format: ItmReportFormat,
  eventsYes: number | null
): { yes: string; no: string } | null {
  const { marks } = itmReportFormatRules[format];
  if (!marks) return null;
  return (eventsYes ?? 0) > 0 ? { yes: marks.yes, no: '' } : { yes: '', no: marks.no };
}

/**
 * A column a format draws from another, so a value typed into it would change nothing: where a
 * mark answers Da or Nu, col. 7's mark follows col. 6.
 */
export function isDerivedItmReportColumn(
  format: ItmReportFormat,
  column: ItmReportColumnKey
): boolean {
  return column === 'eventsNo' && itmReportFormatRules[format].marks !== null;
}

export type ItmReportColumnKind = 'text' | 'count' | 'hours';

/**
 * The 17 columns of anexa nr. 10 after "Nr. crt." (col. 0), with the controls column numbered 16
 * as the standard format numbers it. `computed`: the app fills it from its records; the others
 * are typed. `fillable`: an owner can type one value into every included row at once.
 */
export const itmReportColumns = [
  {
    key: 'activities',
    number: 1,
    kind: 'text',
    label: 'Activități desfășurate',
    computed: true,
    fillable: true,
  },
  {
    key: 'beneficiary',
    number: 2,
    kind: 'text',
    label: 'Beneficiar',
    computed: true,
    fillable: false,
  },
  {
    key: 'caen',
    number: 3,
    kind: 'text',
    label: 'Profil (cod CAEN)',
    computed: true,
    fillable: false,
  },
  {
    key: 'employees',
    number: 4,
    kind: 'count',
    label: 'Total salariați',
    computed: true,
    fillable: false,
  },
  {
    key: 'participants',
    number: 5,
    kind: 'count',
    label: 'Participanți la instruire',
    computed: true,
    fillable: true,
  },
  {
    key: 'eventsYes',
    number: 6,
    kind: 'count',
    label: 'Evenimente: Da',
    computed: true,
    fillable: false,
  },
  {
    key: 'eventsNo',
    number: 7,
    kind: 'count',
    label: 'Evenimente: Nu',
    computed: true,
    fillable: false,
  },
  {
    key: 'minorAccidents',
    number: 8,
    kind: 'count',
    label: 'Accidente ușoare',
    computed: true,
    fillable: false,
  },
  {
    key: 'workAccidents',
    number: 9,
    kind: 'count',
    label: 'Accidente de muncă',
    computed: true,
    fillable: false,
  },
  {
    key: 'commuteAccidents',
    number: 10,
    kind: 'count',
    label: 'Accidente de traseu sau de circulație',
    computed: true,
    fillable: false,
  },
  {
    key: 'dangerousIncidents',
    number: 11,
    kind: 'count',
    label: 'Incidente periculoase',
    computed: true,
    fillable: false,
  },
  {
    key: 'occupationalDiseases',
    number: 12,
    kind: 'count',
    label: 'Boli profesionale',
    computed: false,
    fillable: true,
  },
  {
    key: 'cause',
    number: 13,
    kind: 'text',
    label: 'Cauza producerii',
    computed: true,
    fillable: true,
  },
  {
    key: 'people',
    number: 14,
    kind: 'text',
    label: 'Persoana care a efectuat activitatea',
    computed: true,
    fillable: true,
  },
  {
    key: 'hours',
    number: 15,
    kind: 'hours',
    label: 'Timp alocat (ore)',
    computed: true,
    fillable: true,
  },
  {
    key: 'controls',
    number: 16,
    kind: 'text',
    label: 'Controale ITM',
    computed: false,
    fillable: true,
  },
  {
    key: 'remarks',
    number: 17,
    kind: 'text',
    label: 'Observații',
    // Notes the events no column takes: a disappearance, an accident not yet settled.
    computed: true,
    fillable: true,
  },
] as const satisfies readonly {
  key: string;
  number: number;
  kind: ItmReportColumnKind;
  label: string;
  computed: boolean;
  fillable: boolean;
}[];

type ItmReportColumn = (typeof itmReportColumns)[number];

export type ItmReportColumnKey = ItmReportColumn['key'];

export const itmReportColumnKeys = itmReportColumns.map((column) => column.key) as [
  ItmReportColumnKey,
  ...ItmReportColumnKey[],
];

const itmReportColumnKeySchema = z.enum(itmReportColumnKeys).meta({ id: 'ItmReportColumnKey' });

export type ItmReportFillableColumn = Extract<ItmReportColumn, { fillable: true }>;

export type ItmReportFillableColumnKey = ItmReportFillableColumn['key'];

export const itmReportFillableColumns = itmReportColumns.filter(
  (column): column is ItmReportFillableColumn => column.fillable
);

const fillableColumnKeys = itmReportFillableColumns.map((column) => column.key) as [
  ItmReportFillableColumnKey,
  ...ItmReportFillableColumnKey[],
];

const itmReportFillableColumnKeySchema = z.enum(fillableColumnKeys);

export const itmReportColumnByKey = Object.fromEntries(
  itmReportColumns.map((column) => [column.key, column])
) as { [Key in ItmReportColumnKey]: Extract<ItmReportColumn, { key: Key }> };

/** The columns whose sum the TOTAL row carries, beside the distinct people of col. 14. */
export const itmReportSummedColumns = [
  'eventsYes',
  'eventsNo',
  'minorAccidents',
  'workAccidents',
  'commuteAccidents',
  'dangerousIncidents',
  'occupationalDiseases',
  'hours',
] as const satisfies readonly ItmReportColumnKey[];

const hasAtMostOneDecimal = (value: number) => Math.abs(value * 10 - Math.round(value * 10)) < 1e-6;

const itmReportCountSchema = z.int().min(0).max(1_000_000);

const itmReportHoursSchema = z
  .number()
  .min(0)
  .max(100_000)
  .refine(hasAtMostOneDecimal, { message: 'Hours have at most one decimal.' });

// Only typed text is limited: what the app computes, such as every cause chosen in a semester's
// FIAMs, can run longer, and a frozen report must read back as it was stored.
const itmReportTextSchema = z.string();

const itmReportTypedTextSchema = z.string().max(2000);

const valueSchemas = {
  text: itmReportTypedTextSchema,
  count: itmReportCountSchema,
  hours: itmReportHoursSchema,
} as const;

export function isValidItmReportValue(column: ItmReportColumnKey, value: unknown): boolean {
  return value === null || valueSchemas[itmReportColumnByKey[column].kind].safeParse(value).success;
}

/**
 * `value` is what the report shows: `computed` unless `overridden`. Null is an empty cell.
 * `source` says where `computed` comes from, a short Romanian phrase ("lucrători la 31
 * decembrie", "3 instruiri, 6 h"); null for a typed column.
 */
const cellOf = <Value extends z.ZodType>(value: Value) =>
  z.object({
    value: value.nullable(),
    computed: value.nullable(),
    source: z.string().nullable(),
    overridden: z.boolean(),
  });

const textCell = cellOf(itmReportTextSchema).meta({ id: 'ItmReportTextCell' });
const countCell = cellOf(itmReportCountSchema).meta({ id: 'ItmReportCountCell' });
const hoursCell = cellOf(itmReportHoursSchema).meta({ id: 'ItmReportHoursCell' });

/**
 * Counts under Da and Nu in every format; a format with `marks` prints its mark
 * under Da when the count there is above 0, and under Nu otherwise (`itmReportEventMarks`).
 */
export const itmReportCellsSchema = z.object({
  activities: textCell,
  beneficiary: textCell,
  caen: textCell,
  employees: countCell,
  participants: countCell,
  eventsYes: countCell,
  eventsNo: countCell,
  minorAccidents: countCell,
  workAccidents: countCell,
  commuteAccidents: countCell,
  dangerousIncidents: countCell,
  occupationalDiseases: countCell,
  cause: textCell,
  people: textCell,
  hours: hoursCell,
  controls: textCell,
  remarks: textCell,
});

export type ItmReportCells = z.infer<typeof itmReportCellsSchema>;

export type ItmReportValues = {
  [Key in ItmReportColumnKey]: ItmReportCells[Key]['value'];
};

/**
 * One client. `rows` lists every client an owner may include, those the app leaves out among
 * them with `included` false. `inclusionSource` says why the app includes or leaves it out
 * ("contract din 01.03.2026", "nicio activitate înregistrată").
 */
const itmReportRowSchema = z.object({
  clientId: z.uuid(),
  included: z.boolean(),
  includedComputed: z.boolean(),
  inclusionSource: z.string(),
  cells: itmReportCellsSchema,
});

export type ItmReportRow = z.infer<typeof itmReportRowSchema>;

/** Sums over the included rows. `people` counts the distinct names of col. 14. */
export const itmReportTotalsSchema = z.object({
  // Null in a format with `marks`: its TOTAL label spans cols. 0–7.
  eventsYes: itmReportCountSchema.nullable(),
  eventsNo: itmReportCountSchema.nullable(),
  minorAccidents: itmReportCountSchema,
  workAccidents: itmReportCountSchema,
  commuteAccidents: itmReportCountSchema,
  dangerousIncidents: itmReportCountSchema,
  occupationalDiseases: itmReportCountSchema,
  people: itmReportCountSchema,
  hours: itmReportHoursSchema,
});

export type ItmReportTotals = z.infer<typeof itmReportTotalsSchema>;

/** What the header prints, from the organization; the certificate holder signs as its legal representative. */
export const itmReportHeaderSchema = z.object({
  organizationName: z.string().nullable(),
  countyCode: nullableCountyCodeSchema,
  locality: z.string().nullable(),
  addressLine: z.string().nullable(),
  postalCode: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  cui: z.string().nullable(),
  tradeRegisterNumber: z.string().nullable(),
  tradeRegisterDate: z.iso.date().nullable(),
  authorizationCertificateNumber: z.string().nullable(),
  authorizationCertificateDate: z.iso.date().nullable(),
  legalRepresentativeName: z.string().nullable(),
  legalRepresentativeRole: z.string().nullable(),
  headOfServiceName: z.string().nullable(),
});

export type ItmReportHeader = z.infer<typeof itmReportHeaderSchema>;

export type ItmReportHeaderField = keyof ItmReportHeader;

const itmReportHeaderFields = Object.keys(itmReportHeaderSchema.shape) as [
  ItmReportHeaderField,
  ...ItmReportHeaderField[],
];

const itmReportHeaderFieldSchema = z.enum(itmReportHeaderFields);

/** Every value of the header is asked for, the fax aside, which the app does not keep. */
export function missingItmReportHeaderFields(header: ItmReportHeader): ItmReportHeaderField[] {
  return itmReportHeaderFields.filter((field) => {
    const value = header[field];
    return value === null || value.trim() === '';
  });
}

const itmReportStateSchema = z.enum(['draft', 'sent']).meta({ id: 'ItmReportState' });

/** The report's two signatures (ADR 051), each by the member the slot names. */
export const itmReportSignerSlots = ['legal_representative', 'head_of_service'] as const;
export const itmReportSignerSlotSchema = z.enum(itmReportSignerSlots);
export type ItmReportSignerSlot = z.infer<typeof itmReportSignerSlotSchema>;

export const itmReportSignerSlotLabels: Record<ItmReportSignerSlot, string> = {
  legal_representative: 'Titularul certificatului',
  head_of_service: 'Conducătorul serviciului extern',
};

const itmReportSignerSchema = z.object({ accountId: z.uuid(), name: z.string() });

/** `paper` is a slot the owner left to be signed on the printed report. */
export const itmReportSigningSlotSchema = z.object({
  slot: itmReportSignerSlotSchema,
  state: z.enum(['pending', 'signed', 'paper']),
  signer: itmReportSignerSchema.nullable(),
  signedAt: z.iso.datetime({ offset: true }).nullable(),
});

/** `complete` once every slot not left for paper is signed. */
export const itmReportSigningSchema = z.object({
  round: z.int().min(1),
  startedAt: z.iso.datetime({ offset: true }),
  complete: z.boolean(),
  slots: z.array(itmReportSigningSlotSchema).length(2),
});

export type ItmReportSigning = z.infer<typeof itmReportSigningSchema>;

export type ItmReportSigningSlot = z.infer<typeof itmReportSigningSlotSchema>;

/**
 * The last round, voided by a change to the report, with each slot as it stood then: `pending`
 * was still waiting, and its request went with the round.
 */
export const itmReportVoidedSigningSchema = z.object({
  round: z.int().min(1),
  startedAt: z.iso.datetime({ offset: true }),
  voidedAt: z.iso.datetime({ offset: true }),
  slots: z.array(itmReportSigningSlotSchema).length(2),
});

export type ItmReportVoidedSigning = z.infer<typeof itmReportVoidedSigningSchema>;

export const itmReportSchema = z.object({
  semester: itmReportSemesterSchema,
  // The one in effect: the chosen one, or `defaultFormat`.
  format: itmReportFormatSchema,
  defaultFormat: itmReportFormatSchema,
  offeredFormats: z.array(itmReportFormatSchema).min(1),
  deadline: z.iso.date(),
  state: itmReportStateSchema,
  sentOn: z.iso.date().nullable(),
  registrationNumber: z.string().nullable(),
  // Set once signing starts or the report is marked sent: the values shown are the ones stored
  // then, and nothing more is computed or changed.
  frozenAt: z.iso.datetime({ offset: true }).nullable(),
  // Footnote *1): the service's own outgoing number and date.
  reportNumber: z.string().nullable(),
  reportDate: z.iso.date().nullable(),
  header: itmReportHeaderSchema.extend({ missing: z.array(itmReportHeaderFieldSchema) }),
  rows: z.array(itmReportRowSchema),
  totals: itmReportTotalsSchema,
  // The round of signing under way, or null: none started, or the last one voided by a change.
  // While there is one, the values are the ones its PDF was drawn from and the format is fixed.
  signing: itmReportSigningSchema.nullable(),
  // Null while a round is live, and once a later round has started.
  voidedSigning: itmReportVoidedSigningSchema.nullable(),
});

export type ItmReport = z.infer<typeof itmReportSchema>;

/** What `frozen` stores: the signing is read beside it, as it moves on. */
export const frozenItmReportSchema = itmReportSchema.omit({ signing: true, voidedSigning: true });

/**
 * The member proposed for a slot, or null with why: the report names no legal representative
 * (`no_name`), no member is the person the slot names (`no_member`), or several members bear the
 * legal representative's name (`several_members`). `printedName` is the name the report's header
 * prints for the slot when signing starts, from the organization as it is now.
 */
export const itmReportSigningProposalSchema = z.object({
  slot: itmReportSignerSlotSchema,
  printedName: z.string().nullable(),
  // `email` is where the request goes; null for a member without one.
  signer: itmReportSignerSchema.extend({ email: z.string().nullable() }).nullable(),
  unmatched: z.enum(['no_name', 'no_member', 'several_members']).nullable(),
});

export type ItmReportSigningProposal = z.infer<typeof itmReportSigningProposalSchema>;

export const itmReportSigningProposalsResponseSchema = z.object({
  proposals: z.array(itmReportSigningProposalSchema).length(2),
});

/**
 * The slots whose proposal the owner confirms; the others are left for paper. `replacingRound` is
 * the live round the owner saw, which the start voids, or null when they saw none: a round
 * started or signed since then refuses the start, for the page to be read again.
 */
export const startItmReportSigningRequestSchema = z.object({
  replacingRound: z.int().min(1).nullable(),
  confirmed: z
    .array(itmReportSignerSlotSchema)
    .min(1)
    .max(2)
    .refine((slots) => new Set(slots).size === slots.length, {
      message: 'Each slot is confirmed once.',
    }),
});

export type StartItmReportSigningRequest = z.infer<typeof startItmReportSigningRequestSchema>;

export const itmReportResponseSchema = z.object({ report: itmReportSchema });

const itmReportSummarySchema = z.object({
  semester: itmReportSemesterSchema,
  deadline: z.iso.date(),
  state: itmReportStateSchema,
  sentOn: z.iso.date().nullable(),
});

export type ItmReportSummary = z.infer<typeof itmReportSummarySchema>;

/** The latest semester that has ended, and every semester with a stored report, newest first. */
export const itmReportListResponseSchema = z.object({ items: z.array(itmReportSummarySchema) });

export type ItmReportListResponse = z.infer<typeof itmReportListResponseSchema>;

export const itmReportFileQuerySchema = z.object({
  output: z.enum(['file', 'pdf']).default('file'),
});

// Null empties the cell. The column's kind decides which values it takes: `isValidItmReportValue`.
const itmReportCellValueSchema = z
  .union([z.number().min(0).max(1_000_000), itmReportTypedTextSchema])
  .nullable()
  .meta({ id: 'ItmReportCellValue' });

const itmReportCellChangeSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('set'),
    clientId: z.uuid(),
    column: itmReportColumnKeySchema,
    value: itmReportCellValueSchema,
  }),
  z.object({
    action: z.literal('reset'),
    clientId: z.uuid(),
    column: itmReportColumnKeySchema,
  }),
]);

export type ItmReportCellChange = z.infer<typeof itmReportCellChangeSchema>;

const itmReportRowChangeSchema = z.object({
  clientId: z.uuid(),
  // `computed` returns the row to what the app decides.
  inclusion: z.enum(['include', 'exclude', 'computed']),
});

const itmReportColumnFillSchema = z.object({
  column: itmReportFillableColumnKeySchema,
  value: itmReportCellValueSchema,
});

/**
 * A field left out stays as saved. `format` null returns to the default. `fillColumn` overrides
 * the column in every row included after `rows` applies; `cells` apply last.
 */
export const updateItmReportRequestSchema = z
  .object({
    format: z.union([itmReportFormatSchema, z.null()]).optional(),
    reportNumber: z.string().trim().min(1).max(40).nullish(),
    reportDate: z.iso.date().nullish(),
    rows: z.array(itmReportRowChangeSchema).min(1).max(2000).optional(),
    fillColumn: itmReportColumnFillSchema.optional(),
    cells: z.array(itmReportCellChangeSchema).min(1).max(5000).optional(),
  })
  .refine(somethingSent, { message: 'Send at least one field.' })
  .superRefine(({ fillColumn, cells }, context) => {
    if (fillColumn && !isValidItmReportValue(fillColumn.column, fillColumn.value)) {
      context.addIssue({
        code: 'custom',
        path: ['fillColumn', 'value'],
        message: 'The value does not fit the column.',
      });
    }
    cells?.forEach((change, index) => {
      if (change.action === 'set' && !isValidItmReportValue(change.column, change.value)) {
        context.addIssue({
          code: 'custom',
          path: ['cells', index, 'value'],
          message: 'The value does not fit the column.',
        });
      }
    });
  });

export type UpdateItmReportRequest = z.infer<typeof updateItmReportRequestSchema>;

/** The app does not send the report: the owner records the day it went and the ITM's number. */
export const markItmReportSentRequestSchema = z.object({
  sentOn: z.iso.date(),
  registrationNumber: z.string().trim().min(1).max(60).nullish(),
});

/**
 * What is stored in `itm_reports.overrides`. A cell's key present means overridden, its value
 * null an emptied cell; a row's key present means included or excluded by hand.
 */
export const itmReportOverridesSchema = z.object({
  cells: z
    .record(z.uuid(), z.partialRecord(itmReportColumnKeySchema, itmReportCellValueSchema))
    .default({}),
  rows: z.record(z.uuid(), z.boolean()).default({}),
});

export type ItmReportOverrides = z.infer<typeof itmReportOverridesSchema>;

export type ItmReportDocumentRow = {
  clientId: string;
  values: ItmReportValues;
};

/** The final values the file is drawn from: the included rows in order, numbered from 1 as printed. */
export type ItmReportDocument = {
  semester: ItmReportSemester;
  format: ItmReportFormat;
  reportNumber: string | null;
  reportDate: string | null;
  header: ItmReportHeader;
  rows: ItmReportDocumentRow[];
  totals: ItmReportTotals;
};

export const itmReportErrorReasons = {
  frozen: 'itm_report_frozen',
  semesterNotEnded: 'itm_report_semester_not_ended',
  formatNotOffered: 'itm_report_format_not_offered',
  clientNotInReport: 'itm_report_client_not_in_report',
  columnDerived: 'itm_report_column_derived',
  signingStarted: 'itm_report_signing_started',
  signed: 'itm_report_signed',
  formatLocked: 'itm_report_format_locked',
  slotUnmatched: 'itm_report_slot_unmatched',
  changed: 'itm_report_changed',
  notSigning: 'itm_report_not_signing',
} as const;

/**
 * The points of H.G. 1425/2006 art. 15 (1) a document counts as, when a revision of it is issued
 * in the semester (ADR 051). An empty list counts as none. Covers, drafts and fire-safety
 * documents count for nothing.
 */
export const art15PointsByDocumentType: Readonly<Record<string, readonly number[]>> = {
  decision_training: [7],
  decision_risk_evaluation_team: [1],
  decision_first_aid: [33],
  decision_imminent_danger: [9],
  decision_workers_representative: [26],
  general_training_material: [6],
  own_instructions: [3],
  training_themes: [7, 8],
  test_hiring: [8],
  protective_equipment_list: [20],
  event_registers: [23],
  control_report: [17],
  risk_assessment: [1],
  risk_zones_record: [10],
  prevention_plan: [2],
  employer_briefing: [33],
  control_regulation: [17],
  ssm_duties: [4],
  risk_factor_sheets: [13],
  signing_regulation_annex: [],
};

/** The points of art. 15 (1) of the work the app records outside the documentation set. */
export const art15PointsByActivity = {
  trainingHeld: [7],
  testTaken: [7],
  dutiesAcknowledged: [5],
  // A step or a document of the case in the semester.
  accidentCaseActivity: [22],
  fiamIssued: [23],
} as const satisfies Record<string, readonly number[]>;

/** Col. 1 as the format writes it; an empty string for no points. */
export function formatArt15Points(points: readonly number[], format: ItmReportFormat): string {
  const sorted = [...new Set(points)].sort((a, b) => a - b);
  if (sorted.length === 0) return '';
  switch (format) {
    case 'bihor':
      return sorted.join(';');
    case 'caras_severin':
      return `Art. 15 ${sorted.map((point) => `pct. ${point}`).join('; ')}`;
    default:
      return `Art. 15 alin. (1) pct. ${sorted.join(', ')} din H.G. 1425/2006`;
  }
}
