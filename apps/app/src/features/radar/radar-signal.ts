import {
  caenClassName,
  countNoun,
  countOf,
  type CountyCode,
  countyNames,
  formatCount,
  type RadarItem,
  type RadarSignal,
  type RadarSignalKind,
  uncapitalized,
} from '@ssm-usor/contracts';
import { Landmark, type LucideIcon, Store, TrendingUp, UserRoundPlus } from 'lucide-react';

import { isoToDate, longDateFormat } from '@/lib/dates';

export const radarKindLabels: Record<RadarSignalKind, string> = {
  angajeaza: 'Angajează',
  firma_noua: 'Firmă nouă',
  crestere: 'Personal în creștere',
  achizitie: 'Achiziție publică SSM/SU',
};

export const radarKindIcons: Record<RadarSignalKind, LucideIcon> = {
  angajeaza: UserRoundPlus,
  firma_noua: Store,
  crestere: TrendingUp,
  achizitie: Landmark,
};

export const radarSourceLabels: Record<RadarSignal['source'], string> = {
  anofm: 'ANOFM',
  onrc: 'ONRC',
  mf: 'Ministerul Finanțelor',
  seap: 'SEAP',
};

const monthYear = new Intl.DateTimeFormat('ro-RO', { month: 'long', year: 'numeric' });

const localDate = (isoDate: string) => isoToDate(isoDate) ?? new Date(`${isoDate}T00:00:00`);

// București is a municipality, not a county.
const inCounty = (code: CountyCode) =>
  code === 'B' ? 'București' : `județul ${countyNames[code]}`;

const employees = (count: number) =>
  count === 0 ? 'niciun angajat' : countOf(count, 'angajat', 'angajați');

type HiringFacts = Extract<RadarSignal, { kind: 'angajeaza' }>['facts'];

// The import treats București and Ilfov as one area when it rates an offer, so the row does too.
const area = (county: string) => (county === 'IF' ? 'B' : county);

function employerContext(facts: HiringFacts) {
  const parts: string[] = [];
  if (facts.employees != null) {
    const year =
      facts.employeesYear != null ? ` în bilanțul pe ${facts.employeesYear}` : ' în ultimul bilanț';
    parts.push(
      facts.employees === 0
        ? `Nu avea niciun angajat${year}.`
        : `Avea ${employees(facts.employees)}${year}.`
    );
  }
  if (facts.registeredOn != null) {
    parts.push(`Firmă înregistrată în ${monthYear.format(localDate(facts.registeredOn))}.`);
  }
  if (
    facts.registeredCountyCode != null &&
    facts.workCountyCode != null &&
    area(facts.registeredCountyCode) !== area(facts.workCountyCode)
  ) {
    parts.push(`Sediul e în ${inCounty(facts.registeredCountyCode)}.`);
  }
  return parts;
}

function hiringSentence(facts: HiringFacts, homeCounty: CountyCode) {
  // The occupation stays as ANOFM writes it: its nouns cannot be put into the plural reliably.
  const posts =
    facts.openPositions > 0
      ? countOf(facts.openPositions, 'loc de muncă liber', 'locuri de muncă libere')
      : 'un anunț de angajare';
  const where = facts.workLocality
    ? `, în ${facts.workLocality}${
        facts.workCountyCode && facts.workCountyCode !== homeCounty
          ? ` (${inCounty(facts.workCountyCode)})`
          : ''
      }`
    : '';
  return [`Are ${posts} pentru ${facts.occupation}${where}.`, ...employerContext(facts)].join(' ');
}

function newFirmSentence(facts: Extract<RadarSignal, { kind: 'firma_noua' }>['facts']) {
  const activity = caenClassName(facts.caenCode);
  const registered = `Înregistrată la ${longDateFormat.format(localDate(facts.registeredOn))}`;
  return activity ? `${registered}, activitate: ${uncapitalized(activity)}.` : `${registered}.`;
}

function growthSentence(facts: Extract<RadarSignal, { kind: 'crestere' }>['facts']) {
  const before = facts.employeesFrom === 0 ? 'niciunul' : formatCount(facts.employeesFrom);
  return `Are ${employees(facts.employeesTo)} în bilanțul pe ${facts.yearTo}, față de ${before} pe ${facts.yearFrom}.`;
}

function purchaseSentence(signal: Extract<RadarSignal, { kind: 'achizitie' }>) {
  const { facts } = signal;
  const domain = facts.domain === 'ssm' ? 'SSM' : 'SU';
  const value =
    facts.valueRon === null
      ? ''
      : `, în valoare de ${formatCount(Math.round(facts.valueRon))} ${countNoun(Math.round(facts.valueRon), 'leu', 'lei')}`;
  return `A cumpărat servicii ${domain} în ${monthYear.format(localDate(signal.happenedOn))}: ${facts.title.trim().replace(/\.+$/, '')}${value}.`;
}

export function radarSentence(signal: RadarSignal, homeCounty: CountyCode) {
  switch (signal.kind) {
    case 'angajeaza':
      return hiringSentence(signal.facts, homeCounty);
    case 'firma_noua':
      return newFirmSentence(signal.facts);
    case 'crestere':
      return growthSentence(signal.facts);
    case 'achizitie':
      return purchaseSentence(signal);
  }
}

// The list is ranked by its strongest signal, so that one leads the row.
export const rowSignals = (item: RadarItem): RadarSignal[] =>
  [...item.signals].sort((a, b) => b.strength - a.strength);

// The API sends only web addresses; a value from a public file is still never trusted to be one.
export function safeWebUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export function websiteLabel(value: string) {
  return value
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '');
}

// A source may write two numbers in one field; only the first is dialled.
export function telHref(phone: string) {
  const first = phone.split(/[/,;]/)[0] ?? '';
  const digits = first.replace(/[^\d+]/g, '');
  return digits.replace(/\D/g, '').length >= 6 ? `tel:${digits}` : null;
}

export const mailHref = (email: string) =>
  /^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(email.trim()) ? `mailto:${email.trim()}` : null;
