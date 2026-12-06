import { type CountyCode, foldText } from '@ssm-usor/contracts';
import { z } from 'zod';

import type { AnafLookup } from './anaf';
import { addMonths } from './dates';
import { type HttpClient, sleep } from './http';
import type { RadarStore } from './store';
import type { HiringFacts, Organization, Signal, SignalStrength } from './types';

export const fewEmployees = 2;
export const youngFirmMonths = 24;
// A young firm that already employs more has most likely found a provider (Mircea, 2026-12-06:
// one offer at a firm of 159 registered in February 2025 is not a lead).
export const youngFirmMaxEmployees = 9;
// One CUI a request, 1.2 s each as measured: 500 take some 10 minutes, which keeps the whole ANOFM
// step under 20 within the job's 45. The employers left over are looked up on the following days.
export const balanceSheetLimit = 500;
const balanceSheetPauseMs = 1_100;
const balanceSheetFailuresInARow = 10;

export const balanceSheetUrl = (cui: string, year: number) =>
  `https://webservicesp.anaf.ro/bilant?an=${year}&cui=${cui}`;

// Balance sheets are due by the end of May; ANAF serves a year's from the summer after it.
export function balanceSheetYear(today: string) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return month >= 7 ? year - 1 : year - 2;
}

const balanceSheetSchema = z.object({
  i: z
    .array(
      z.object({
        val_indicator: z.number().nullable().catch(null),
        val_den_indicator: z.string().catch(''),
      })
    )
    .catch([]),
});

export function balanceSheetEmployees(payload: unknown): number | null {
  const parsed = balanceSheetSchema.safeParse(payload);
  if (!parsed.success) return null;
  const line = parsed.data.i.find((indicator) =>
    foldText(indicator.val_den_indicator).includes('numar mediu de salariati')
  );
  const value = line?.val_indicator;
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

export type BalanceSheetLookup = (cui: string, year: number) => Promise<number | null>;

export function createBalanceSheetLookup(
  http: HttpClient,
  pauseMs = balanceSheetPauseMs
): BalanceSheetLookup {
  let asked = false;
  return async (cui, year) => {
    if (asked) await sleep(pauseMs);
    asked = true;
    return balanceSheetEmployees(await http.json(balanceSheetUrl(cui, year)));
  };
}

export type StrongReason = 'few_employees' | 'young' | 'new_site';

// Firms seated in București hire in Ilfov, and the reverse, as part of one labour market.
const area = (county: CountyCode) => (county === 'IF' ? 'B' : county);

export function strongReasons(facts: HiringFacts, today: string): StrongReason[] {
  const reasons: StrongReason[] = [];
  if (typeof facts.employees === 'number' && facts.employees <= fewEmployees)
    reasons.push('few_employees');
  if (
    facts.registeredOn &&
    facts.registeredOn >= addMonths(today, -youngFirmMonths) &&
    (facts.employees == null || facts.employees <= youngFirmMaxEmployees)
  )
    reasons.push('young');
  if (
    facts.workCountyCode &&
    facts.registeredCountyCode &&
    area(facts.workCountyCode) !== area(facts.registeredCountyCode)
  )
    reasons.push('new_site');
  return reasons;
}

export interface EmployerReport {
  employers: number;
  balanceSheetsCarried: number;
  balanceSheetsAsked: number;
  balanceSheetsFailed: number;
  balanceSheetsLeft: number;
  withoutBalanceSheet: number;
  strong: number;
  strongBy: Record<StrongReason, number>;
}

// A registration date costs ANAF a hundredth of a request and is read again every day; a headcount
// costs a whole request and is carried from the employer's stored offers for the year it names.
export async function addEmployerFacts(
  context: { store: RadarStore; anaf: AnafLookup; today: string; log: (line: string) => void },
  signals: readonly Signal[],
  organizations: ReadonlyMap<string, Organization>,
  balanceSheets: BalanceSheetLookup | null,
  limit = balanceSheetLimit
): Promise<{ signals: Signal[]; report: EmployerReport }> {
  const cuis = [...new Set(signals.map((signal) => signal.cui))];
  const records = await context.anaf(cuis);
  const year = balanceSheetYear(context.today);
  const carried = await context.store.employerHeadcounts(cuis);
  const report: EmployerReport = {
    employers: cuis.length,
    balanceSheetsCarried: 0,
    balanceSheetsAsked: 0,
    balanceSheetsFailed: 0,
    balanceSheetsLeft: 0,
    withoutBalanceSheet: 0,
    strong: 0,
    strongBy: { few_employees: 0, young: 0, new_site: 0 },
  };
  const headcounts = new Map<string, number | null>();
  let failuresInARow = 0;
  for (const cui of cuis) {
    const stored = carried.get(cui);
    if (stored && stored.employeesYear >= year) {
      headcounts.set(cui, stored.employees);
      report.balanceSheetsCarried++;
      continue;
    }
    if (
      !balanceSheets ||
      report.balanceSheetsAsked >= limit ||
      failuresInARow >= balanceSheetFailuresInARow
    ) {
      report.balanceSheetsLeft++;
      continue;
    }
    report.balanceSheetsAsked++;
    try {
      headcounts.set(cui, await balanceSheets(cui, year));
      failuresInARow = 0;
    } catch (error) {
      report.balanceSheetsFailed++;
      if (++failuresInARow === balanceSheetFailuresInARow)
        context.log(`ANAF balance sheets: stopped after ${failuresInARow} failures in a row.`);
      if (failuresInARow === 1) context.log(`ANAF balance sheet of ${cui}: ${String(error)}`);
    }
    if (report.balanceSheetsAsked % 200 === 0)
      context.log(`  ANAF balance sheets: ${report.balanceSheetsAsked} asked`);
  }
  for (const value of headcounts.values()) if (value === null) report.withoutBalanceSheet++;

  const result = signals.map((signal): Signal => {
    if (signal.kind !== 'angajeaza') return signal;
    const facts: HiringFacts = {
      ...(signal.facts as HiringFacts),
      registeredOn: records.get(signal.cui)?.registeredOn ?? null,
      registeredCountyCode: organizations.get(signal.cui)?.countyCode ?? null,
    };
    if (headcounts.has(signal.cui)) {
      facts.employees = headcounts.get(signal.cui)!;
      facts.employeesYear = year;
    } else {
      delete facts.employees;
      delete facts.employeesYear;
    }
    const reasons = strongReasons(facts, context.today);
    for (const reason of reasons) report.strongBy[reason]++;
    const strength: SignalStrength = reasons.length > 0 ? 2 : 1;
    if (strength === 2) report.strong++;
    return { ...signal, facts, strength };
  });
  return { signals: result, report };
}
