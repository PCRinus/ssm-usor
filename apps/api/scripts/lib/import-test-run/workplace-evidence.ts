import { foldText } from '@ssm-usor/contracts';

import type { ResultRow } from './compare';

type Source = { file: string; quote: string };

export interface WorkplaceEvidence {
  sources: Source[];
  excluded: { name: string; addressLine: string | null; sources: Source[] }[];
  eligible: boolean;
}

export interface EvidencePair {
  expectedRow: number;
  readRow: number;
}

const identity = (row: ResultRow, field: string) => foldText(String(row.values[field] ?? ''));

function consistent(a: ResultRow, b: ResultRow, all: ResultRow[], source: Source) {
  if (!a.workplaceEvidence?.eligible || !b.workplaceEvidence?.eligible) return false;
  const office = a.values.is_registered_office;
  if (typeof office !== 'boolean' || office !== b.values.is_registered_office) return false;
  for (const field of ['address_line', 'locality', 'county_code']) {
    const left = identity(a, field);
    const right = identity(b, field);
    if (left && right && left !== right) return false;
  }

  const names = [identity(a, 'name'), identity(b, 'name')];
  if (!names.every(Boolean) || names[0] === names[1]) return false;
  const passage = ` ${foldText(source.quote)} `;
  if (!names.some((name) => name.includes(' ') && passage.includes(` ${name} `))) return false;

  const street = identity(a, 'address_line') || identity(b, 'address_line');
  const competes = (name: string, address: string) =>
    names.includes(name) ||
    (!!name && passage.includes(` ${name} `)) ||
    (!!street && street === address);
  for (const side of [a.workplaceEvidence, b.workplaceEvidence]) {
    if (
      side.excluded.some(
        (site) =>
          competes(foldText(site.name), foldText(site.addressLine ?? '')) ||
          site.sources.some((s) => s.file === source.file && s.quote === source.quote)
      )
    )
      return false;
  }
  return !all.some(
    (other) =>
      other !== a &&
      other !== b &&
      competes(identity(other, 'name'), identity(other, 'address_line'))
  );
}

interface Citation {
  file: string;
  quote: string;
  expected: Set<number>;
  read: Set<number>;
}

function citations(expected: ResultRow[], got: ResultRow[]) {
  const sources = new Map<string, Citation>();
  const collect = (rows: ResultRow[], side: 'expected' | 'read') => {
    for (const [index, row] of rows.entries()) {
      for (const { file, quote } of row.workplaceEvidence?.sources ?? []) {
        if (!file.trim() || quote.trim().length < 20 || foldText(quote).split(' ').length < 4)
          continue;
        const key = JSON.stringify([file, quote]);
        const citation = sources.get(key) ?? {
          file,
          quote,
          expected: new Set<number>(),
          read: new Set<number>(),
        };
        citation[side].add(index);
        sources.set(key, citation);
      }
    }
  };
  collect(expected, 'expected');
  collect(got, 'read');
  return sources.values();
}

export function evidencePairs(
  expected: ResultRow[],
  got: ResultRow[],
  strict: [number | null, number | null][],
  texts: ReadonlyMap<string, string>
): EvidencePair[] {
  const freeLeft = new Set(strict.flatMap(([a, b]) => (b === null ? [a] : [])));
  const freeRight = new Set(strict.flatMap(([a, b]) => (a === null ? [b] : [])));
  const shared = new Map<ResultRow, number>();
  const count = (row: ResultRow) => shared.set(row, (shared.get(row) ?? 0) + 1);
  const possible: EvidencePair[] = [];
  const all = [...expected, ...got];
  // A strict match can hide a competing citation if we look only at the remaining sites.
  for (const { file, quote, expected: left, read: right } of citations(expected, got)) {
    if (!left.size || !right.size) continue;
    const text = texts.get(file);
    const start = text?.indexOf(quote);
    if (start === undefined || start < 0 || start !== text?.lastIndexOf(quote)) continue;
    for (const index of left) count(expected[index]!);
    for (const index of right) count(got[index]!);
    if (left.size !== 1 || right.size !== 1) continue;
    const [expectedRow] = left;
    const [readRow] = right;
    if (expectedRow === undefined || readRow === undefined) continue;
    if (!freeLeft.has(expectedRow) || !freeRight.has(readRow)) continue;
    if (consistent(expected[expectedRow]!, got[readRow]!, all, { file, quote })) {
      possible.push({ expectedRow, readRow });
    }
  }
  return possible.filter(
    ({ expectedRow, readRow }) =>
      shared.get(expected[expectedRow]!) === 1 && shared.get(got[readRow]!) === 1
  );
}
