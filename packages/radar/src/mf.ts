import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

import { foldText, isValidCui } from '@ssm-usor/contracts';

import { signalExpiry } from './dates';
import type { GrowthFacts, Signal } from './types';

// The data files name their columns I1…I20; the dictionary beside each says which is which, and
// the indicators differ between kinds of filers, so the column is read from it, never assumed.
export function employeesColumn(dictionary: string) {
  for (const line of dictionary.split(/\r?\n/u)) {
    const [label, code] = line.split(';');
    if (label && code && foldText(label) === 'numar mediu de salariati')
      return code.trim().toUpperCase();
  }
  throw new Error('The balance-sheet dictionary has no "Numar mediu de salariati" indicator.');
}

export interface Headcounts {
  // A blank indicator in a filed balance sheet counts as none: the firm filed and declared nobody.
  employees: Map<string, number>;
  rows: number;
  blanks: Set<string>;
}

export function readHeadcountLine(
  line: string,
  columns: { cui: number; employees: number }
): { cui: string; employees: number | null } | null {
  const fields = line.split(',');
  const cui = (fields[columns.cui] ?? '').trim();
  if (!isValidCui(cui)) return null;
  const raw = (fields[columns.employees] ?? '').trim();
  if (!raw) return { cui, employees: null };
  const employees = Number(raw);
  return Number.isInteger(employees) && employees >= 0 ? { cui, employees } : null;
}

export async function readHeadcounts(path: string, column: string, into?: Headcounts) {
  const result: Headcounts = into ?? { employees: new Map(), rows: 0, blanks: new Set() };
  const lines = createInterface({ input: createReadStream(path, 'latin1'), crlfDelay: Infinity });
  let columns: { cui: number; employees: number } | null = null;
  for await (const line of lines) {
    if (!columns) {
      const names = line.split(',').map((name) => name.trim().toUpperCase());
      columns = { cui: names.indexOf('CUI'), employees: names.indexOf(column) };
      if (columns.cui < 0 || columns.employees < 0)
        throw new Error(`${path} has no CUI or ${column} column.`);
      continue;
    }
    if (!line.trim()) continue;
    result.rows++;
    const row = readHeadcountLine(line, columns);
    if (!row) continue;
    if (row.employees === null) result.blanks.add(row.cui);
    const employees = row.employees ?? 0;
    result.employees.set(row.cui, Math.max(employees, result.employees.get(row.cui) ?? 0));
  }
  return result;
}

// ADR 049: at least two more on average, or the first employee.
export function grew(from: number, to: number) {
  return to >= from + 2 || (from === 0 && to >= 1);
}

export function growthSignals(
  previous: ReadonlyMap<string, number>,
  latest: ReadonlyMap<string, number>,
  years: { from: number; to: number },
  published: { on: string; url: string },
  blankBefore: ReadonlySet<string> = new Set()
) {
  const signals: Signal[] = [];
  for (const [cui, employeesTo] of latest) {
    const employeesFrom = previous.get(cui);
    if (employeesFrom === undefined || !grew(employeesFrom, employeesTo)) continue;
    const facts: GrowthFacts = {
      yearFrom: years.from,
      employeesFrom,
      yearTo: years.to,
      employeesTo,
    };
    signals.push({
      cui,
      kind: 'crestere',
      // From a written 0 only: a blank headcount is no evidence the firm had nobody employed.
      strength: employeesFrom === 0 && !blankBefore.has(cui) ? 2 : 1,
      happenedOn: published.on,
      expiresOn: signalExpiry(published.on),
      facts,
      source: 'mf',
      sourceRef: `${years.to}:${cui}`,
      sourceUrl: published.url,
    });
  }
  return signals;
}
