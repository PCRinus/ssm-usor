import { foldText, isValidCui, normalizeCui } from '@ssm-usor/contracts';

import { dayMonthYear, excelSerialDate, isDate, signalExpiry } from './dates';
import { cleanText } from './names';
import type { PurchaseFacts, Signal } from './types';

export type Domain = PurchaseFacts['domain'];

// CPV codes SEAP's buyers actually used for SSM and SU services (research of 2026-12-05 on the
// first quarter of 2025). A narrow code is a purchase of that service; a broad one also covers
// unrelated consulting, so it counts only when the title names SSM or SU.
const serviceCodes: Record<string, Domain> = {
  '71317200': 'ssm',
  '71317210': 'ssm',
  '75251110': 'su',
  '71317100': 'su',
};
const broadCodes = new Set([
  '71317000',
  '79417000',
  '71356200',
  '90711100',
  '80530000',
  '80550000',
]);

const ssmWords =
  /\bs ?s ?m\b|\bsecuritat\w* (?:si )?(?:a )?sanatat\w*|\bsanatat\w* (?:si )?(?:a )?securitat\w*|\bprotecti\w* muncii\b|\bsecuritat\w* muncii\b/u;
const suWords =
  /\bp ?s ?i\b|\bs ?u\b|\bsituati\w* de urgenta\b|\bprevenir\w* (?:si stinger\w* )?(?:a )?incendi\w*|\baparar\w* impotriva incendi\w*|\bprotecti\w* civil\w*|\bp ?s ?i ?s ?u\b/u;

export const cpvRoot = (code: string) => /^(\d{8})/u.exec(code.trim())?.[1] ?? null;

export function purchaseDomain(cpvCode: string, title: string): Domain | null {
  const root = cpvRoot(cpvCode);
  if (!root) return null;
  const text = foldText(title);
  const named: Domain | null = ssmWords.test(text) ? 'ssm' : suWords.test(text) ? 'su' : null;
  if (serviceCodes[root]) return named ?? serviceCodes[root];
  if (broadCodes.has(root)) return named;
  return null;
}

export type SpreadsheetRow = Record<string, string | number | null | undefined>;

export interface PurchaseColumns {
  buyerName: string;
  buyerCui: string;
  reference: string;
  publishedOn: string;
  title: string;
  cpv: string;
  contractType: string;
  value: string | null;
}

// The quarterly files are of two kinds (direct purchases, award notifications) whose titles on
// data.gov.ro are not reliable; the header says which it is.
export function purchaseColumns(header: readonly string[]): PurchaseColumns | null {
  const find = (pattern: RegExp) => header.find((name) => pattern.test(foldText(name))) ?? null;
  const columns = {
    buyerName: find(/^autoritate contractanta$/u),
    buyerCui: find(/^cui autoritate contractanta$/u),
    reference: find(/^numar (?:achizitie directa|notificare)$/u),
    publishedOn: find(/^data publicare$/u),
    title: find(/^(?:denumire achizitie|obiectul achizitiei)$/u),
    cpv: find(/^cod cpv$/u),
    contractType: find(/^tip contract$/u),
    value: find(/^valoare achizitie/u),
  };
  const { value, ...rest } = columns;
  if (Object.values(rest).some((name) => name === null)) return null;
  return { ...(rest as Omit<PurchaseColumns, 'value'>), value };
}

export function spreadsheetDate(value: string | number | null | undefined) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (/^\d+(?:\.\d+)?$/u.test(text)) return excelSerialDate(Number(text));
  const iso = text.slice(0, 10);
  if (isDate(iso)) return iso;
  return dayMonthYear(text);
}

function amount(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(String(value).replace(/\s/gu, ''));
  return Number.isFinite(number) && number >= 0 ? Math.round(number * 100) / 100 : null;
}

export type PurchaseOutcome =
  | { signal: Signal; buyerName: string }
  | { skipped: 'not_ssm_su' | 'not_services' | 'no_cui' | 'expired' | 'incomplete' };

export function purchaseSignal(
  row: SpreadsheetRow,
  columns: PurchaseColumns,
  today: string,
  datasetUrl: string
): PurchaseOutcome {
  const text = (name: string | null) => (name === null ? null : cleanText(String(row[name] ?? '')));
  const title = text(columns.title);
  const cpv = text(columns.cpv);
  if (!title || !cpv) return { skipped: 'incomplete' };
  const domain = purchaseDomain(cpv, title);
  if (!domain) return { skipped: 'not_ssm_su' };
  if (foldText(text(columns.contractType) ?? '') !== 'servicii') return { skipped: 'not_services' };
  const cui = normalizeCui(text(columns.buyerCui) ?? '')?.cui;
  if (!cui || !isValidCui(cui)) return { skipped: 'no_cui' };
  const reference = text(columns.reference);
  const publishedOn = spreadsheetDate(row[columns.publishedOn]);
  const buyerName = text(columns.buyerName);
  if (!reference || !publishedOn || !buyerName) return { skipped: 'incomplete' };
  const expiresOn = signalExpiry(publishedOn);
  if (expiresOn < today) return { skipped: 'expired' };
  const facts: PurchaseFacts = {
    domain,
    cpvCode: cpv.slice(0, 10),
    title: title.slice(0, 300),
    valueRon: columns.value === null ? null : amount(row[columns.value]),
  };
  return {
    buyerName,
    signal: {
      cui,
      kind: 'achizitie',
      strength: 1,
      happenedOn: publishedOn,
      expiresOn,
      facts,
      source: 'seap',
      sourceRef: reference,
      sourceUrl: datasetUrl,
    },
  };
}
