import { z } from 'zod';

import { sentTogether, somethingSent } from './partial-update';
import { startingTrainingIntervals } from './training-categories';

export const fireSmokingPolicies = ['forbidden_everywhere', 'designated_places'] as const;

export const fireSmokingPolicySchema = z.enum(fireSmokingPolicies);

export type FireSmokingPolicy = z.infer<typeof fireSmokingPolicySchema>;

export const fireSmokingPolicyLabels: Record<FireSmokingPolicy, string> = {
  forbidden_everywhere: 'Fumatul este interzis în toate spațiile unității',
  designated_places: 'Fumatul este permis numai în locurile amenajate și marcate',
};

export const workplaceKinds = ['fixed_space', 'mobile_site'] as const;

export const workplaceKindSchema = z.enum(workplaceKinds);

export type WorkplaceKind = z.infer<typeof workplaceKindSchema>;

export const workplaceKindLabels: Record<WorkplaceKind, string> = {
  fixed_space: 'Spațiu fix',
  mobile_site: 'Șantier temporar sau mobil',
};

/** The rows of OMAI 163/2007 annex 6, named by the built area one extinguisher covers. */
export const fireAnnexNorms = [
  'administrative_300',
  'commercial_200',
  'residential_level',
  'mixed_300',
  'other_150',
] as const;

export type FireAnnexNorm = (typeof fireAnnexNorms)[number];

/** An annex 6 row, or `none` for a space the annex has no row for, such as a workshop. */
export const fireExtinguisherNorms = [...fireAnnexNorms, 'none'] as const;

export const fireExtinguisherNormSchema = z.enum(fireExtinguisherNorms);

export type FireExtinguisherNorm = z.infer<typeof fireExtinguisherNormSchema>;

/** As annex 6 words its rows: the category, what it covers, and the orientative minimum. */
export const fireExtinguisherNormLabels: Record<
  FireExtinguisherNorm,
  { label: string; description: string; rate: string | null }
> = {
  administrative_300: {
    label: 'Clădiri administrative',
    description:
      'Sedii ale administrației publice centrale și locale; sedii de fundații, organizații neguvernamentale, asociații, agenții și altele asemenea; sedii de birouri.',
    rate: '1 buc./300 m²',
  },
  commercial_200: {
    label: 'Clădiri comerciale',
    description:
      'Comerț alimentar și nealimentar; magazine generale; alimentație publică (restaurante, braserii și altele asemenea); spații și încăperi destinate serviciilor.',
    rate: '1 buc./200 m²',
  },
  residential_level: {
    label: 'Clădiri de locuit',
    description: 'Blocuri; locuințe unifamiliale. Cu caracter de recomandare.',
    rate: '1 buc./nivel/apartament',
  },
  mixed_300: {
    label: 'Clădiri civile cu funcțiuni mixte',
    description: 'Comerț, birouri, reuniuni.',
    rate: '1 buc./300 m²',
  },
  other_150: {
    label: 'Alte amenajări',
    description:
      'Circuri mobile; scene și tribune amenajate provizoriu în aer liber (pentru spectacole, mitinguri, competiții sportive etc.); studiouri de radio, televiziune, îndeosebi cu public.',
    rate: '1 buc./150 m²',
  },
  none: {
    label: 'Fără normă din anexa 6',
    description:
      'Spațiul nu se încadrează în niciuna dintre categoriile anexei 6, de exemplu un atelier. Nu se calculează un minim orientativ.',
    rate: null,
  },
};

// Annex 6 counts dwellings by level or apartment, not by area.
const squareMetresPerExtinguisher: Record<FireAnnexNorm, number | null> = {
  administrative_300: 300,
  commercial_200: 200,
  residential_level: null,
  mixed_300: 300,
  other_150: 150,
};

/**
 * Annex 6's orientative minimum of extinguishers for a floor area, at least one; null for a
 * dwelling. A hint for the app only: never printed and never a reason to refuse generation.
 */
export function minimumExtinguishers(floorAreaM2: number, norm: FireAnnexNorm) {
  const divisor = squareMetresPerExtinguisher[norm];
  if (divisor === null) return null;
  return Math.max(1, Math.ceil(floorAreaM2 / divisor));
}

/** A mobile site has neither a floor area nor an annex 6 norm, whatever it kept from before. */
export const workplaceHasAreaAndNorm = (kind: WorkplaceKind) => kind === 'fixed_space';

export const fireEquipmentKinds = [
  'extinguisher',
  'sand_box',
  'fire_post',
  'fire_blanket',
  'other',
] as const;

export const fireEquipmentKindSchema = z.enum(fireEquipmentKinds);

export type FireEquipmentKind = z.infer<typeof fireEquipmentKindSchema>;

export const fireEquipmentKindLabels: Record<FireEquipmentKind, string> = {
  extinguisher: 'Stingător',
  sand_box: 'Ladă cu nisip',
  fire_post: 'Pichet de incendiu',
  fire_blanket: 'Pătură antifoc',
  other: 'Alt mijloc',
};

export const fireExtinguishingAgents = ['powder', 'co2', 'foam', 'water', 'clean_agent'] as const;

export const fireExtinguishingAgentSchema = z.enum(fireExtinguishingAgents);

export type FireExtinguishingAgent = z.infer<typeof fireExtinguishingAgentSchema>;

export const fireExtinguishingAgentLabels: Record<FireExtinguishingAgent, string> = {
  powder: 'Pulbere',
  co2: 'Dioxid de carbon (CO₂)',
  foam: 'Spumă mecanică',
  water: 'Apă pulverizată',
  clean_agent: 'Agent curat',
};

const agentLetters: Record<FireExtinguishingAgent, string> = {
  powder: 'P',
  co2: 'G',
  foam: 'SM',
  water: 'AP',
  clean_agent: 'GI',
};

/**
 * "P6", "G3": the agent's letters and the capacity, as the trade prints an extinguisher. A
 * wheeled one has the same code; documents say "carosabil" beside it.
 */
export function extinguisherCode(agent: FireExtinguishingAgent, capacity: number) {
  return `${agentLetters[agent]}${capacity}`;
}

export const fireInstallationKinds = [
  'detection_alarm',
  'interior_hydrants',
  'exterior_hydrants',
  'sprinklers',
  'smoke_exhaust',
  'emergency_lighting',
  'lightning_protection',
  'gas_detection',
  'other',
] as const;

export const fireInstallationKindSchema = z.enum(fireInstallationKinds);

/**
 * The installations whose checks the installation register keeps (OMAI 163/2007 art. 142), so
 * that a client under ten employees with one gets the register. The client list counts the same
 * kinds in SQL; a test holds the two together.
 */
export const fireInstallationKindsWithRegister = [
  'detection_alarm',
  'interior_hydrants',
  'exterior_hydrants',
  'sprinklers',
  'smoke_exhaust',
  'gas_detection',
] as const satisfies readonly (typeof fireInstallationKinds)[number][];

export type FireInstallationKind = z.infer<typeof fireInstallationKindSchema>;

export const fireInstallationKindLabels: Record<FireInstallationKind, string> = {
  detection_alarm: 'Instalație de detectare, semnalizare și avertizare la incendiu',
  interior_hydrants: 'Hidranți interiori',
  exterior_hydrants: 'Hidranți exteriori',
  sprinklers: 'Instalație de stingere cu sprinklere',
  smoke_exhaust: 'Instalație de evacuare a fumului și a gazelor fierbinți',
  emergency_lighting: 'Iluminat de siguranță',
  lightning_protection: 'Instalație de protecție împotriva trăsnetului',
  gas_detection: 'Instalație de detectare a gazelor',
  other: 'Altă instalație',
};

const optionalText = (min: number, max: number) => z.string().trim().min(min).max(max).nullish();

// OMAI 712/2005: art. 21 asks two hours at least; art. 26 sets ranges by kind of staff, none past six
// months, so every interval its list offers is in this range.
const fireTrainingFields = {
  periodicTrainingHours: z.int().min(2).max(8),
  administrativeTrainingIntervalMonths: z.int().min(1).max(6),
  workerTrainingIntervalMonths: z.int().min(1).max(6),
  trainingFirstMonth: z.int().min(1).max(12),
  trainingDayFrom: z.int().min(1).max(31),
  trainingDayTo: z.int().min(1).max(31),
};

/**
 * What the card opens on while a client has no fire-safety schedule: the law's minimum duration and
 * each category's starting interval. The first month and the days come from the occupational safety
 * schedule when it has them; nothing else is copied (ADR 018, ADR 039).
 */
export const fireSafetyStartingValues = {
  periodicTrainingHours: 2,
  administrativeTrainingIntervalMonths: startingTrainingIntervals.su.technical_administrative,
  workerTrainingIntervalMonths: startingTrainingIntervals.su.execution,
} as const;

type FireCalendar = {
  trainingFirstMonth: number | null;
  trainingDayFrom: number | null;
  trainingDayTo: number | null;
};

/**
 * What an import adds to a fire-safety schedule it writes where the client had none: the card shows
 * its starting values only while nothing of the schedule is saved, so the duration and the
 * calendar the import leaves empty take them, as the card would have shown them (ADR 039).
 */
export function fireScheduleStartFills(
  fire: FireCalendar & { periodicTrainingHours: number | null },
  occupational: FireCalendar
): Partial<Record<keyof FireCalendar | 'periodicTrainingHours', number>> {
  const fills: Partial<Record<keyof FireCalendar | 'periodicTrainingHours', number>> = {};
  if (fire.periodicTrainingHours === null) {
    fills.periodicTrainingHours = fireSafetyStartingValues.periodicTrainingHours;
  }
  if (fire.trainingFirstMonth === null && occupational.trainingFirstMonth !== null) {
    fills.trainingFirstMonth = occupational.trainingFirstMonth;
  }
  if (fire.trainingDayFrom === null && fire.trainingDayTo === null) {
    if (occupational.trainingDayFrom !== null) fills.trainingDayFrom = occupational.trainingDayFrom;
    if (occupational.trainingDayTo !== null) fills.trainingDayTo = occupational.trainingDayTo;
  }
  return fills;
}

export const clientFireSafetySchema = z.object({
  periodicTrainingHours: fireTrainingFields.periodicTrainingHours.nullable(),
  administrativeTrainingIntervalMonths:
    fireTrainingFields.administrativeTrainingIntervalMonths.nullable(),
  workerTrainingIntervalMonths: fireTrainingFields.workerTrainingIntervalMonths.nullable(),
  trainingFirstMonth: fireTrainingFields.trainingFirstMonth.nullable(),
  trainingDayFrom: fireTrainingFields.trainingDayFrom.nullable(),
  trainingDayTo: fireTrainingFields.trainingDayTo.nullable(),
  smokingPolicy: fireSmokingPolicySchema.nullable(),
  smokingPlace: z.string().nullable(),
  wasteKinds: z.array(z.string()),
  wasteContractor: z.string().nullable(),
  // Null where decision 7 names the workers on duty.
  wasteCollectors: z.string().nullable(),
  // Other firms work on the premises, which decision 9 then controls quarterly (ADR 019).
  hasThirdParties: z.boolean(),
});

export type ClientFireSafety = z.infer<typeof clientFireSafetySchema>;

export const clientFireSafetyResponseSchema = z.object({
  fireSafety: clientFireSafetySchema,
  // False until the first save, with every field empty: the app then opens on the starting values.
  exists: z.boolean(),
});

export type ClientFireSafetyResponse = z.infer<typeof clientFireSafetyResponseSchema>;

// A field left out stays as saved, and null clears it (ADR 044).
export const updateClientFireSafetyRequestSchema = z
  .object({
    periodicTrainingHours: fireTrainingFields.periodicTrainingHours.nullish(),
    administrativeTrainingIntervalMonths:
      fireTrainingFields.administrativeTrainingIntervalMonths.nullish(),
    workerTrainingIntervalMonths: fireTrainingFields.workerTrainingIntervalMonths.nullish(),
    trainingFirstMonth: fireTrainingFields.trainingFirstMonth.nullish(),
    trainingDayFrom: fireTrainingFields.trainingDayFrom.nullish(),
    trainingDayTo: fireTrainingFields.trainingDayTo.nullish(),
    smokingPolicy: fireSmokingPolicySchema.nullish(),
    // Kept only with designated places; the API drops it with any other policy (ADR 019).
    smokingPlace: optionalText(2, 240),
    wasteKinds: z
      .array(z.string().trim().min(2).max(240))
      .max(12)
      .refine(
        (kinds) => new Set(kinds.map((kind) => kind.toLocaleLowerCase('ro'))).size === kinds.length,
        { message: 'A kind of waste appears twice.' }
      )
      .optional(),
    wasteContractor: optionalText(2, 160),
    wasteCollectors: optionalText(2, 160),
    hasThirdParties: z.boolean().optional(),
  })
  .refine(somethingSent, { message: 'Send at least one field.' })
  .refine(sentTogether('trainingDayFrom', 'trainingDayTo'), {
    path: ['trainingDayTo'],
    message: 'The first and the last day are sent together.',
  })
  .refine((value) => value.smokingPlace === undefined || value.smokingPolicy !== undefined, {
    path: ['smokingPlace'],
    message: 'The smoking place is sent with the smoking policy.',
  })
  .refine(
    (value) =>
      value.trainingDayFrom == null ||
      value.trainingDayTo == null ||
      value.trainingDayFrom <= value.trainingDayTo,
    { path: ['trainingDayTo'], message: 'The last day cannot precede the first.' }
  );

export type UpdateClientFireSafetyRequest = z.infer<typeof updateClientFireSafetyRequestSchema>;

const capacity = z.int().min(1).max(250);
const manufacturedYear = z.int().min(1990).max(2100);

export const fireEquipmentRequestSchema = z
  .object({
    workplaceId: z.uuid(),
    kind: fireEquipmentKindSchema,
    agent: fireExtinguishingAgentSchema.nullish(),
    // Kilograms or litres.
    capacity: capacity.nullish(),
    wheeled: z.boolean().default(false),
    label: optionalText(1, 80),
    location: optionalText(2, 160),
    manufacturedYear: manufacturedYear.nullish(),
    lastServiceOn: z.iso.date().nullish(),
    nextServiceOn: z.iso.date().nullish(),
    maintainer: optionalText(2, 160),
  })
  .refine((unit) => (unit.kind === 'extinguisher') === (unit.agent != null), {
    path: ['agent'],
    message: 'An extinguisher has an agent; other equipment has none.',
  })
  .refine((unit) => (unit.kind === 'extinguisher') === (unit.capacity != null), {
    path: ['capacity'],
    message: 'An extinguisher has a capacity; other equipment has none.',
  })
  .refine((unit) => !unit.wheeled || unit.kind === 'extinguisher', {
    path: ['wheeled'],
    message: 'Only an extinguisher is wheeled.',
  });

export type FireEquipmentRequest = z.infer<typeof fireEquipmentRequestSchema>;

export const fireEquipmentSchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  workplaceId: z.uuid(),
  kind: fireEquipmentKindSchema,
  agent: fireExtinguishingAgentSchema.nullable(),
  capacity: capacity.nullable(),
  wheeled: z.boolean(),
  label: z.string().nullable(),
  location: z.string().nullable(),
  manufacturedYear: manufacturedYear.nullable(),
  lastServiceOn: z.iso.date().nullable(),
  nextServiceOn: z.iso.date().nullable(),
  maintainer: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type FireEquipment = z.infer<typeof fireEquipmentSchema>;

export const fireEquipmentResponseSchema = z.object({ equipment: fireEquipmentSchema });

export type FireEquipmentResponse = z.infer<typeof fireEquipmentResponseSchema>;

export const fireEquipmentListResponseSchema = z.object({ items: z.array(fireEquipmentSchema) });

export type FireEquipmentListResponse = z.infer<typeof fireEquipmentListResponseSchema>;

export const fireInstallationRequestSchema = z
  .object({
    workplaceId: z.uuid(),
    kind: fireInstallationKindSchema,
    description: optionalText(2, 240),
    maintainer: optionalText(2, 160),
    lastCheckOn: z.iso.date().nullish(),
    nextCheckOn: z.iso.date().nullish(),
  })
  .refine((installation) => installation.kind !== 'other' || installation.description != null, {
    path: ['description'],
    message: 'Describe an installation of another kind.',
  });

export type FireInstallationRequest = z.infer<typeof fireInstallationRequestSchema>;

export const fireInstallationSchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  workplaceId: z.uuid(),
  kind: fireInstallationKindSchema,
  description: z.string().nullable(),
  maintainer: z.string().nullable(),
  lastCheckOn: z.iso.date().nullable(),
  nextCheckOn: z.iso.date().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type FireInstallation = z.infer<typeof fireInstallationSchema>;

export const fireInstallationResponseSchema = z.object({ installation: fireInstallationSchema });

export type FireInstallationResponse = z.infer<typeof fireInstallationResponseSchema>;

export const fireInstallationListResponseSchema = z.object({
  items: z.array(fireInstallationSchema),
});

export type FireInstallationListResponse = z.infer<typeof fireInstallationListResponseSchema>;

export const fireSubstancesStates = ['undecided', 'none', 'listed'] as const;

export const fireSubstancesStateSchema = z.enum(fireSubstancesStates);

export type FireSubstancesState = z.infer<typeof fireSubstancesStateSchema>;

/**
 * The texts of a substance besides its name, classification and quantity, in the order the list
 * prints them, each with the section of the safety data sheet it is copied from. Legea 307/2006
 * art. 19 lit. f) asks the list to mention them; empty, they print as a gap (ADR 018).
 */
export const fireSubstanceDetails = [
  'physicalChemicalProperties',
  'identificationCodes',
  'healthEnvironmentRisks',
  'protectionMeans',
  'interventionMeasures',
  'extinguishingAgents',
  'storagePlace',
  'handling',
] as const;

export type FireSubstanceDetail = (typeof fireSubstanceDetails)[number];

export const fireSubstanceDetailLabels: Record<
  FireSubstanceDetail,
  { label: string; dataSheet: string }
> = {
  physicalChemicalProperties: {
    label: 'Proprietăți fizico-chimice',
    dataSheet: 'fișa cu date de securitate, secțiunea 9',
  },
  identificationCodes: {
    label: 'Coduri de identificare',
    dataSheet: 'fișa cu date de securitate, secțiunile 1, 3 și 14',
  },
  healthEnvironmentRisks: {
    label: 'Riscuri pentru sănătate și mediu',
    dataSheet: 'fișa cu date de securitate, secțiunile 2, 11 și 12',
  },
  protectionMeans: {
    label: 'Mijloace de protecție recomandate',
    dataSheet: 'fișa cu date de securitate, secțiunea 8',
  },
  interventionMeasures: {
    label: 'Măsuri de intervenție și de prim ajutor',
    dataSheet: 'fișa cu date de securitate, secțiunile 4, 5 și 6',
  },
  extinguishingAgents: {
    label: 'Substanțe pentru stingere, neutralizare sau decontaminare',
    dataSheet: 'fișa cu date de securitate, secțiunile 5 și 6',
  },
  storagePlace: {
    label: 'Locul de depozitare',
    dataSheet: 'fișa cu date de securitate, secțiunea 7',
  },
  handling: {
    label: 'Modul de manipulare',
    dataSheet: 'fișa cu date de securitate, secțiunea 7',
  },
};

/** The longest text each field of a substance takes, as the table's checks have it. */
export const fireSubstanceMaxLengths = {
  name: 160,
  classification: 600,
  quantity: 160,
  physicalChemicalProperties: 1000,
  identificationCodes: 600,
  healthEnvironmentRisks: 1000,
  protectionMeans: 1000,
  interventionMeasures: 1000,
  extinguishingAgents: 600,
  storagePlace: 600,
  handling: 1000,
} as const;

const limits = fireSubstanceMaxLengths;

export const fireSubstanceRequestSchema = z.object({
  name: z.string().trim().min(2).max(limits.name),
  // Under the CLP regulation: the hazard classes and categories with their H statements. Either
  // left out makes the entry incomplete, which the set waits for (ADR 041).
  classification: optionalText(2, limits.classification),
  quantity: optionalText(1, limits.quantity),
  physicalChemicalProperties: optionalText(2, limits.physicalChemicalProperties),
  identificationCodes: optionalText(2, limits.identificationCodes),
  healthEnvironmentRisks: optionalText(2, limits.healthEnvironmentRisks),
  protectionMeans: optionalText(2, limits.protectionMeans),
  interventionMeasures: optionalText(2, limits.interventionMeasures),
  extinguishingAgents: optionalText(2, limits.extinguishingAgents),
  storagePlace: optionalText(2, limits.storagePlace),
  handling: optionalText(2, limits.handling),
});

export type FireSubstanceRequest = z.infer<typeof fireSubstanceRequestSchema>;

export const fireSubstanceSchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  name: z.string(),
  classification: z.string().nullable(),
  quantity: z.string().nullable(),
  physicalChemicalProperties: z.string().nullable(),
  identificationCodes: z.string().nullable(),
  healthEnvironmentRisks: z.string().nullable(),
  protectionMeans: z.string().nullable(),
  interventionMeasures: z.string().nullable(),
  extinguishingAgents: z.string().nullable(),
  storagePlace: z.string().nullable(),
  handling: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type FireSubstance = z.infer<typeof fireSubstanceSchema>;

/** What the list 5.3 cannot print without: an entry missing either is incomplete (ADR 041). */
export const fireSubstanceEssentials = ['classification', 'quantity'] as const;

export type FireSubstanceEssential = (typeof fireSubstanceEssentials)[number];

export const missingSubstanceEssentials = (
  substance: Record<FireSubstanceEssential, string | null>
): FireSubstanceEssential[] => fireSubstanceEssentials.filter((field) => !substance[field]?.trim());

export const fireSubstanceResponseSchema = z.object({ substance: fireSubstanceSchema });

export type FireSubstanceResponse = z.infer<typeof fireSubstanceResponseSchema>;

/**
 * What a product's safety data sheet fills in a substance (ADR 018). The quantity and the storage
 * place are the client's own and never come from the sheet.
 */
export const safetySheetDraftFields = [
  'name',
  'classification',
  'physicalChemicalProperties',
  'identificationCodes',
  'healthEnvironmentRisks',
  'protectionMeans',
  'interventionMeasures',
  'extinguishingAgents',
  'handling',
] as const;

export type SafetySheetDraftField = (typeof safetySheetDraftFields)[number];

/** Null where the sheet does not say. */
export const safetySheetDraftSchema = z.object(
  Object.fromEntries(safetySheetDraftFields.map((field) => [field, z.string().nullable()])) as {
    [Field in SafetySheetDraftField]: z.ZodNullable<z.ZodString>;
  }
);

export type SafetySheetDraft = z.infer<typeof safetySheetDraftSchema>;

export const readSafetySheetResponseSchema = z.object({
  draft: safetySheetDraftSchema,
  // H statements, CAS, EC and UN numbers the reading wrote that the file does not hold, left out
  // of the draft.
  droppedCodes: z.int().min(0),
  credits: z.int().min(0),
});

export type ReadSafetySheetResponse = z.infer<typeof readSafetySheetResponseSchema>;

/** One PDF with a text layer, as a supplier sends it (ADR 018). */
export const safetySheetLimits = { maxBytes: 10 * 1024 * 1024, maxPages: 40 } as const;

export const safetySheetErrorReasons = {
  notPdf: 'safety_sheet_not_pdf',
  tooLarge: 'safety_sheet_too_large',
  tooManyPages: 'safety_sheet_too_many_pages',
  scanned: 'safety_sheet_scanned',
  unreadable: 'safety_sheet_unreadable',
  notASheet: 'safety_sheet_not_a_sheet',
  failed: 'safety_sheet_failed',
  unavailable: 'safety_sheet_unavailable',
} as const;

export const fireSubstancesResponseSchema = z.object({
  state: fireSubstancesStateSchema,
  items: z.array(fireSubstanceSchema),
});

export type FireSubstancesResponse = z.infer<typeof fireSubstancesResponseSchema>;

export const updateFireSubstancesStateRequestSchema = z.object({
  state: fireSubstancesStateSchema,
});

export type UpdateFireSubstancesStateRequest = z.infer<
  typeof updateFireSubstancesStateRequestSchema
>;

export const fireSubstancesStateResponseSchema = z.object({ state: fireSubstancesStateSchema });

export type FireSubstancesStateResponse = z.infer<typeof fireSubstancesStateResponseSchema>;

/**
 * A free row of a workplace's maintenance and check schedule, for what the inventory does not
 * hold; optional, it never blocks generation (ADR 018).
 */
export const fireMaintenanceItemRequestSchema = z.object({
  workplaceId: z.uuid(),
  subject: z.string().trim().min(2).max(160),
  // As printed: "anual", "la 6 luni".
  intervalLabel: z.string().trim().min(2).max(60),
  checkedBy: z.string().trim().min(2).max(160),
});

export type FireMaintenanceItemRequest = z.infer<typeof fireMaintenanceItemRequestSchema>;

export const fireMaintenanceItemSchema = z.object({
  id: z.uuid(),
  clientId: z.uuid(),
  workplaceId: z.uuid(),
  subject: z.string(),
  intervalLabel: z.string(),
  checkedBy: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type FireMaintenanceItem = z.infer<typeof fireMaintenanceItemSchema>;

export const fireMaintenanceItemResponseSchema = z.object({ item: fireMaintenanceItemSchema });

export type FireMaintenanceItemResponse = z.infer<typeof fireMaintenanceItemResponseSchema>;

export const fireMaintenanceItemListResponseSchema = z.object({
  items: z.array(fireMaintenanceItemSchema),
});

export type FireMaintenanceItemListResponse = z.infer<typeof fireMaintenanceItemListResponseSchema>;

export const fireBuildingClassifications = ['civil', 'production', 'storage', 'mixed'] as const;

export const fireBuildingClassificationSchema = z.enum(fireBuildingClassifications);

export type FireBuildingClassification = z.infer<typeof fireBuildingClassificationSchema>;

/** As OMAI 89/2013 annex 4 words them, inside a sentence. */
export const fireBuildingClassificationLabels: Record<FireBuildingClassification, string> = {
  civil: 'civilă',
  production: 'de producție',
  storage: 'de depozitare',
  mixed: 'cu funcțiuni mixte',
};

// numeric(10, 2) in the database.
const maxDecimal = 99_999_999;

const yearBuilt = z
  .int()
  .min(1800)
  .refine((year) => year <= new Date().getFullYear(), {
    message: 'A building cannot be built in a later year.',
  });

/**
 * The building of a fixed-space workplace, every fact optional, for the site sheet 7.1 (ADR 020).
 * The detection and alarm, the safety lighting, the hydrants and the lightning protection are
 * not here: the sheet reads them from the installations.
 */
export const fireBuildingRequestSchema = z.object({
  yearBuilt: yearBuilt.nullish(),
  builtAreaM2: z.number().positive().max(maxDecimal).nullish(),
  // "P", "P+1E", "S+P+4E".
  levels: optionalText(1, 40),
  classification: fireBuildingClassificationSchema.nullish(),
  structure: optionalText(2, 120),
  heatingFuel: optionalText(2, 80),
  // What the gas is used for; null where the building uses none or nobody said.
  gasUse: optionalText(2, 120),
  electricalMaintainer: optionalText(2, 160),
  electricalLastCheckOn: z.iso.date().nullish(),
  waterReserveM3: z.number().min(0).max(maxDecimal).nullish(),
  notes: optionalText(2, 1000),
});

export type FireBuildingRequest = z.infer<typeof fireBuildingRequestSchema>;

export const fireBuildingSchema = z.object({
  clientId: z.uuid(),
  workplaceId: z.uuid(),
  yearBuilt: z.int().nullable(),
  builtAreaM2: z.number().nullable(),
  levels: z.string().nullable(),
  classification: fireBuildingClassificationSchema.nullable(),
  structure: z.string().nullable(),
  heatingFuel: z.string().nullable(),
  gasUse: z.string().nullable(),
  electricalMaintainer: z.string().nullable(),
  electricalLastCheckOn: z.iso.date().nullable(),
  waterReserveM3: z.number().nullable(),
  notes: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type FireBuilding = z.infer<typeof fireBuildingSchema>;

export const fireBuildingResponseSchema = z.object({ building: fireBuildingSchema });

export type FireBuildingResponse = z.infer<typeof fireBuildingResponseSchema>;

export const fireBuildingListResponseSchema = z.object({ items: z.array(fireBuildingSchema) });

export type FireBuildingListResponse = z.infer<typeof fireBuildingListResponseSchema>;
