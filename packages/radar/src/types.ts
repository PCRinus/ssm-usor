import type { CountyCode } from '@ssm-usor/contracts';

export const signalKinds = ['angajeaza', 'firma_noua', 'crestere', 'achizitie'] as const;
export type SignalKind = (typeof signalKinds)[number];

export const signalSources = ['anofm', 'onrc', 'mf', 'seap'] as const;
export type SignalSource = (typeof signalSources)[number];

export const contactSources = ['overture', 'onrc', 'anaf', 'institutii_publice'] as const;
export type ContactSource = (typeof contactSources)[number];

export type PositionPrecision = 'exact' | 'locality';

// Absent until the run has looked the employer up; employees null when it filed no balance
// sheet for employeesYear.
export interface EmployerFacts {
  employees?: number | null;
  employeesYear?: number | null;
  registeredOn?: string | null;
  registeredCountyCode?: CountyCode | null;
}

export interface HiringFacts extends EmployerFacts {
  occupation: string;
  openPositions: number;
  workLocality: string | null;
  workCountyCode: CountyCode | null;
  offerId: number;
}

export interface NewFirmFacts {
  registeredOn: string;
  caenCode: string | null;
}

export interface GrowthFacts {
  yearFrom: number;
  employeesFrom: number;
  yearTo: number;
  employeesTo: number;
}

export interface PurchaseFacts {
  domain: 'ssm' | 'su';
  cpvCode: string;
  title: string;
  valueRon: number | null;
}

export type SignalFacts = HiringFacts | NewFirmFacts | GrowthFacts | PurchaseFacts;

// 2 when the signal says the organisation most likely has no provider yet; the list ranks it first.
export type SignalStrength = 1 | 2;

export interface Signal {
  cui: string;
  kind: SignalKind;
  strength: SignalStrength;
  happenedOn: string;
  expiresOn: string;
  facts: SignalFacts;
  source: SignalSource;
  sourceRef: string;
  sourceUrl: string | null;
}

export interface OrganizationDetails {
  cui: string;
  name: string;
  legalForm: string | null;
  caenCode: string | null;
  countyCode: CountyCode;
  locality: string;
  addressLine: string | null;
}

export interface Contact {
  value: string;
  source: ContactSource;
}

export interface Position {
  lat: number;
  lon: number;
  precision: PositionPrecision;
}

export interface Organization extends OrganizationDetails {
  phone: Contact | null;
  email: Contact | null;
  website: Contact | null;
  position: Position | null;
}

export interface Locality {
  countyCode: CountyCode;
  name: string;
  nameKey: string;
  lat: number;
  lon: number;
}
