import {
  type CountyCode,
  countyCodes,
  type FireExtinguisherNorm,
  fireExtinguisherNorms,
  type LightingKind,
  lightingKinds,
  romanianCounties,
  sanitaryFacilities,
  unansweredWorkplaceRiskSheetQuestions,
  workplaceHasAreaAndNorm,
  workplaceKinds,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import type {
  WorkplaceListResponse,
  WorkplaceRequest,
  WorkplaceResponse,
} from '@/api/generated/api';

export type Workplace = WorkplaceResponse['workplace'];

export type ListedWorkplace = WorkplaceListResponse['items'][number];

const optionalText = (max: number, what: string) =>
  z
    .string()
    .trim()
    .max(max, `${what} are cel mult ${max} de caractere.`)
    .refine(
      (value) => value.length === 0 || value.length >= 2,
      `${what} are cel puțin 2 caractere.`
    );

// Typed with a comma or a point, to one decimal, as the room's metres are measured.
const roomMetres = (value: string) => {
  const trimmed = value.trim().replace(',', '.');
  if (!/^\d+(\.\d)?$/.test(trimmed)) return null;
  const metres = Number(trimmed);
  return metres >= 0.5 && metres <= 1000 ? metres : null;
};

const metresText = (metres: number | null) =>
  metres === null ? '' : String(metres).replace('.', ',');

const validArea = (value: string) =>
  /^[0-9]+$/.test(value) && Number(value) >= 1 && Number(value) <= 1_000_000;

// Form values are strings so inputs stay controlled; the API request is derived on submit.
export const workplaceFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Introdu denumirea (cel puțin 2 caractere).')
      .max(160, 'Denumirea are cel mult 160 de caractere.'),
    isRegisteredOffice: z.boolean(),
    officeHasActivity: z.boolean(),
    countyCode: z
      .string()
      .refine(
        (value) => value === '' || (countyCodes as readonly string[]).includes(value),
        'Alege un județ din listă.'
      ),
    locality: z.string().trim().max(120, 'Localitatea are cel mult 120 de caractere.'),
    addressLine: z.string().trim().max(240, 'Adresa are cel mult 240 de caractere.'),
    activity: optionalText(160, 'Activitatea'),
    kind: z.enum(workplaceKinds),
    floorAreaM2: z.string().trim(),
    extinguisherNorm: z
      .string()
      .refine(
        (value) => value === '' || (fireExtinguisherNorms as readonly string[]).includes(value),
        'Alege o normă din listă.'
      ),
    assemblyPoint: optionalText(240, 'Punctul de adunare'),
    combustibleMaterials: optionalText(600, 'Textul'),
    ignitionSources: optionalText(600, 'Textul'),
    fireRiskEquipment: optionalText(600, 'Textul'),
    specificMeasures: optionalText(600, 'Textul'),
    sanitaryFacilities: z.array(z.enum(sanitaryFacilities)),
    noSanitaryFacilities: z.boolean(),
    otherSanitaryFacilities: optionalText(300, 'Textul'),
    sufficientLighting: z.enum(['', 'yes', 'no']),
    lightingKind: z.enum(['', ...lightingKinds]),
    roomSizeVaries: z.boolean(),
    roomLengthM: z.string(),
    roomWidthM: z.string(),
    roomHeightM: z.string(),
  })
  // A mobile site hides the room as it does the area; neither blocks the save once hidden.
  .superRefine((values, context) => {
    if (values.kind === 'mobile_site' || values.roomSizeVaries) return;
    for (const path of ['roomLengthM', 'roomWidthM', 'roomHeightM'] as const) {
      if (values[path].trim() !== '' && roomMetres(values[path]) === null) {
        context.addIssue({
          code: 'custom',
          path: [path],
          message: 'Scrie metrii ca număr de la 0,5 la 1000, cu cel mult o zecimală.',
        });
      }
    }
  })
  // A mobile site hides the area, so a bad one typed before must not block the save.
  .refine(
    (values) =>
      !workplaceHasAreaAndNorm(values.kind) ||
      values.floorAreaM2 === '' ||
      validArea(values.floorAreaM2),
    {
      path: ['floorAreaM2'],
      message: 'Introdu suprafața în metri pătrați, un număr întreg de la 1 la 1.000.000.',
    }
  );

export type WorkplaceFormValues = z.infer<typeof workplaceFormSchema>;

export const emptyWorkplaceForm: WorkplaceFormValues = {
  name: '',
  isRegisteredOffice: false,
  officeHasActivity: true,
  countyCode: '',
  locality: '',
  addressLine: '',
  activity: '',
  kind: 'fixed_space',
  floorAreaM2: '',
  extinguisherNorm: '',
  assemblyPoint: '',
  combustibleMaterials: '',
  ignitionSources: '',
  fireRiskEquipment: '',
  specificMeasures: '',
  sanitaryFacilities: [],
  noSanitaryFacilities: false,
  otherSanitaryFacilities: '',
  sufficientLighting: '',
  lightingKind: '',
  roomSizeVaries: false,
  roomLengthM: '',
  roomWidthM: '',
  roomHeightM: '',
};

export function toWorkplaceForm(workplace: Workplace): WorkplaceFormValues {
  return {
    name: workplace.name,
    isRegisteredOffice: workplace.isRegisteredOffice,
    officeHasActivity: workplace.officeHasActivity,
    countyCode: workplace.countyCode ?? '',
    locality: workplace.locality ?? '',
    addressLine: workplace.addressLine ?? '',
    activity: workplace.activity ?? '',
    kind: workplace.kind,
    floorAreaM2: workplace.floorAreaM2?.toString() ?? '',
    extinguisherNorm: workplace.extinguisherNorm ?? '',
    assemblyPoint: workplace.assemblyPoint ?? '',
    combustibleMaterials: workplace.combustibleMaterials ?? '',
    ignitionSources: workplace.ignitionSources ?? '',
    fireRiskEquipment: workplace.fireRiskEquipment ?? '',
    specificMeasures: workplace.specificMeasures ?? '',
    sanitaryFacilities: workplace.sanitaryFacilities ?? [],
    noSanitaryFacilities: workplace.sanitaryFacilities?.length === 0,
    otherSanitaryFacilities: workplace.otherSanitaryFacilities ?? '',
    sufficientLighting:
      workplace.sufficientLighting === null ? '' : workplace.sufficientLighting ? 'yes' : 'no',
    lightingKind: workplace.lightingKind ?? '',
    roomSizeVaries: workplace.roomSizeVaries === true,
    roomLengthM: metresText(workplace.roomLengthM),
    roomWidthM: metresText(workplace.roomWidthM),
    roomHeightM: metresText(workplace.roomHeightM),
  };
}

export function toWorkplaceRequest(values: WorkplaceFormValues): WorkplaceRequest {
  return {
    name: values.name,
    isRegisteredOffice: values.isRegisteredOffice,
    officeHasActivity: values.officeHasActivity || !values.isRegisteredOffice,
    countyCode: values.countyCode ? (values.countyCode as CountyCode) : null,
    locality: values.locality || null,
    addressLine: values.addressLine || null,
    activity: values.activity || null,
    kind: values.kind,
    floorAreaM2: validArea(values.floorAreaM2) ? Number(values.floorAreaM2) : null,
    extinguisherNorm: (values.extinguisherNorm || null) as FireExtinguisherNorm | null,
    assemblyPoint: values.assemblyPoint || null,
    combustibleMaterials: values.combustibleMaterials || null,
    ignitionSources: values.ignitionSources || null,
    fireRiskEquipment: values.fireRiskEquipment || null,
    specificMeasures: values.specificMeasures || null,
  };
}

// Sent only from the dialog's own section: the route keeps a sheet answer left out as saved, so
// a change made elsewhere never rewrites them.
export function toWorkplaceRiskSheetRequest(
  values: WorkplaceFormValues
): Partial<WorkplaceRequest> {
  return {
    sanitaryFacilities: values.noSanitaryFacilities
      ? []
      : values.sanitaryFacilities.length > 0
        ? sanitaryFacilities.filter((facility) => values.sanitaryFacilities.includes(facility))
        : null,
    otherSanitaryFacilities: values.otherSanitaryFacilities || null,
    sufficientLighting:
      values.sufficientLighting === '' ? null : values.sufficientLighting === 'yes',
    lightingKind: (values.lightingKind || null) as LightingKind | null,
    // A mobile site is never asked its room, so what it kept from before stays as saved.
    ...(values.kind !== 'mobile_site' && {
      roomSizeVaries: values.roomSizeVaries,
      roomLengthM: roomMetres(values.roomLengthM),
      roomWidthM: roomMetres(values.roomWidthM),
      roomHeightM: roomMetres(values.roomHeightM),
    }),
  };
}

// The route replaces the whole row, so a change made outside the dialog sends the rest as saved.
export const workplaceRequestOf = (workplace: Workplace) =>
  toWorkplaceRequest(toWorkplaceForm(workplace));

// What generating the fire-safety set asks of every workplace (ADR 018), in the dialog's order;
// the specific measures are optional, a mobile site has no area and no norm, and a registered
// office where no activity takes place is asked nothing (ADR 041).
const requiredFireFields = [
  ['activity', 'workplace-activity'],
  ['floorAreaM2', 'workplace-floor-area'],
  ['extinguisherNorm', 'workplace-norm'],
  ['assemblyPoint', 'workplace-assembly-point'],
  ['combustibleMaterials', 'workplace-combustible-materials'],
  ['ignitionSources', 'workplace-ignition-sources'],
  ['fireRiskEquipment', 'workplace-fire-risk-equipment'],
] as const satisfies readonly (readonly [keyof Workplace, string])[];

const areaAndNorm = new Set<keyof Workplace>(['floorAreaM2', 'extinguisherNorm']);

export function firstMissingFireField(workplace: Workplace) {
  if (!workplace.officeHasActivity) return null;
  const asked = workplaceHasAreaAndNorm(workplace.kind)
    ? requiredFireFields
    : requiredFireFields.filter(([field]) => !areaAndNorm.has(field));
  return asked.find(([field]) => workplace[field] === null)?.[1] ?? null;
}

const riskSheetFields = {
  sanitaryFacilities: 'workplace-sanitary',
  lighting: 'workplace-lighting',
  roomSize: 'workplace-room-length',
} as const;

export function firstMissingRiskSheetField(workplace: Workplace) {
  const [missing] = unansweredWorkplaceRiskSheetQuestions(workplace, {
    mobile: workplace.kind === 'mobile_site',
  });
  return missing ? riskSheetFields[missing] : null;
}

const countyNames = new Map<string, string>(
  romanianCounties.map((county) => [county.code, county.name])
);

type Address = Pick<Workplace, 'countyCode' | 'locality' | 'addressLine'>;

// The registered office as the client's own data has it, when the workplace reads differently.
// Only what the client has filled in counts: an address line it lacks is not a disagreement,
// and adopting must not blank the workplace's.
export function differingClientAddress(workplace: Workplace, client: Address): Address | null {
  if (!workplace.isRegisteredOffice) return null;
  const parts = ['countyCode', 'locality', 'addressLine'] as const;
  const differs = parts.some(
    (part) => client[part] && client[part].trim() !== (workplace[part] ?? '').trim()
  );
  if (!differs) return null;
  return {
    countyCode: client.countyCode ?? workplace.countyCode,
    locality: client.locality ?? workplace.locality,
    addressLine: client.addressLine ?? workplace.addressLine,
  };
}

export function workplaceAddress(workplace: Address) {
  const county = workplace.countyCode ? countyNames.get(workplace.countyCode) : null;
  return [workplace.addressLine, workplace.locality, county === workplace.locality ? null : county]
    .filter(Boolean)
    .join(', ');
}
