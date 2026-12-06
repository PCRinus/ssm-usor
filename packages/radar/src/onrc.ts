import { type CountyCode, isValidCui, normalizeCui } from '@ssm-usor/contracts';

import { addressLine } from './anaf';
import { addDays, dayMonthYear, signalExpiry } from './dates';
import { isSoleTraderForm, isSoleTraderName, onrcLegalForm } from './legal-forms';
import { textLines } from './lines';
import { cleanText, cleanWebsite, countyCodeFromName, localityName } from './names';
import type { NewFirmFacts, OrganizationDetails, Signal } from './types';

export const newFirmDays = 90;

export interface OnrcFirm {
  cui: string;
  name: string;
  legalForm: string | null;
  registrationCode: string;
  registeredOn: string | null;
  countyCode: CountyCode | null;
  locality: string | null;
  addressLine: string | null;
  website: string | null;
}

const required = ['DENUMIRE', 'CUI', 'COD_INMATRICULARE', 'DATA_INMATRICULARE', 'FORMA_JURIDICA'];

export function onrcColumns(headerLine: string) {
  const names = headerLine
    .replace(/^\uFEFF/u, '')
    .trim()
    .split('^');
  const index = new Map(names.map((name, at) => [name.trim().toUpperCase(), at]));
  for (const name of required)
    if (!index.has(name)) throw new Error(`ONRC's firms file has no ${name} column.`);
  return index;
}

export function readOnrcLine(line: string, columns: ReadonlyMap<string, number>): OnrcFirm | null {
  const fields = line.replace(/\r$/u, '').split('^');
  const get = (name: string) => {
    const at = columns.get(name);
    return at === undefined ? '' : (fields[at] ?? '');
  };
  const cui = normalizeCui(get('CUI'))?.cui.replace(/^0+/u, '');
  if (!cui || !isValidCui(cui)) return null;
  const name = cleanText(get('DENUMIRE'));
  if (!name) return null;
  const countyCode = countyCodeFromName(get('ADR_JUDET'));
  return {
    cui,
    name,
    legalForm: onrcLegalForm(get('FORMA_JURIDICA')),
    registrationCode: get('COD_INMATRICULARE').trim(),
    registeredOn: dayMonthYear(get('DATA_INMATRICULARE')),
    countyCode,
    locality: localityName(get('ADR_LOCALITATE'), countyCode),
    // Block, staircase, floor and flat are left out: a firm's seat is often someone's home.
    addressLine: addressLine([get('ADR_DEN_STRADA'), get('ADR_NR_STRADA')]),
    website: cleanWebsite(get('WEB')),
  };
}

// Sole traders' registration numbers start with F (J for companies, C for cooperatives).
export const isSoleTrader = (firm: Pick<OnrcFirm, 'legalForm' | 'name' | 'registrationCode'>) =>
  isSoleTraderForm(firm.legalForm) ||
  isSoleTraderName(firm.name) ||
  /^F/iu.test(firm.registrationCode);

export function onrcDetails(firm: OnrcFirm, caenCode: string | null): OrganizationDetails | null {
  if (!firm.countyCode || !firm.locality) return null;
  return {
    cui: firm.cui,
    name: firm.name,
    legalForm: firm.legalForm,
    caenCode,
    countyCode: firm.countyCode,
    locality: firm.locality,
    addressLine: firm.addressLine,
  };
}

export function isNewFirm(firm: OnrcFirm, today: string) {
  return (
    firm.registeredOn !== null &&
    firm.registeredOn >= addDays(today, -newFirmDays) &&
    firm.registeredOn <= today &&
    !isSoleTrader(firm)
  );
}

export function newFirmSignal(firm: OnrcFirm, datasetUrl: string): Signal {
  const registeredOn = firm.registeredOn!;
  const facts: NewFirmFacts = { registeredOn, caenCode: null };
  return {
    cui: firm.cui,
    kind: 'firma_noua',
    strength: 1,
    happenedOn: registeredOn,
    expiresOn: signalExpiry(registeredOn),
    facts,
    source: 'onrc',
    sourceRef: firm.registrationCode || firm.cui,
    sourceUrl: datasetUrl,
  };
}

// The national file is some 700 MB; it is read line by line, never held whole.
export async function scanOnrc(path: string, onFirm: (firm: OnrcFirm) => void) {
  let columns: Map<string, number> | null = null;
  let rows = 0;
  let unreadable = 0;
  for await (const line of textLines(path)) {
    if (!columns) {
      columns = onrcColumns(line);
      continue;
    }
    if (!line.trim()) continue;
    rows++;
    const firm = readOnrcLine(line, columns);
    if (firm) onFirm(firm);
    else unreadable++;
  }
  return { rows, unreadable };
}
