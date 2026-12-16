import { cuiWithoutVatPrefix, foldText } from '@ssm-usor/contracts';

import { type EvidencePair, evidencePairs, type WorkplaceEvidence } from './workplace-evidence';

export type Value = string | number | boolean | null;

export interface ResultRow {
  // What the row is about, alike in both results, strongest first: a person's name, then CNP.
  identities: string[];
  // Rows of one group left unpaired by identity are paired in order: two readings of one
  // training date that disagree are one row with a wrong date, not one missed and one extra.
  // Null where two rows are never the same thing told apart by a value, as two posts.
  group: string | null;
  workplaceEvidence?: WorkplaceEvidence;
  workplaceIndex?: number | null;
  values: Record<string, Value>;
}

export type Sections = Record<string, ResultRow[]>;

export const outcomes = ['found', 'missed', 'wrong', 'extra'] as const;

export type Outcome = (typeof outcomes)[number];

export type Counts = Record<Outcome, number>;

export interface Difference {
  section: string;
  // The row's place in the confirmed result, or in the reading's for an extra row.
  row: number;
  field: string;
  outcome: Exclude<Outcome, 'found'>;
  expected: Value;
  got: Value;
}

export interface Comparison extends Score {
  evidenceComparison?: Score & { pairs: EvidencePair[] };
}

export interface Score {
  unresolvedWorkplaceLinks: Record<string, { rows: number; fields: Counts }>;
  sections: Record<string, Counts>;
  fields: Record<string, Counts>;
  totals: Counts;
  score: number | null;
  differences: Difference[];
}

export const noCounts = (): Counts => ({ found: 0, missed: 0, wrong: 0, extra: 0 });

const empty = (value: Value | undefined) =>
  value === null || value === undefined || (typeof value === 'string' && value.trim() === '');

export function sameValue(a: Value, b: Value) {
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b);
  return foldText(String(a)) === foldText(String(b));
}

export function outcomeOf(expected: Value | undefined, got: Value | undefined): Outcome | null {
  if (empty(expected)) return empty(got) ? null : 'extra';
  if (empty(got)) return 'missed';
  return sameValue(expected!, got!) ? 'found' : 'wrong';
}

// A composite identity of blank parts, as `|` from a nameless row, names nothing, and would pair
// such rows in list order.
const isIdentity = (identity: string | undefined): identity is string =>
  identity !== undefined && identity.split('|').some((part) => part.trim() !== '');

export function pairRows(
  expected: ResultRow[],
  got: ResultRow[],
  compatible: (expected: ResultRow, got: ResultRow) => boolean = () => true
) {
  const pairs: [number | null, number | null][] = [];
  const free = new Set(got.map((_, index) => index));
  let unpaired = expected.map((_, index) => index);
  const passes = Math.max(0, ...[...expected, ...got].map((row) => row.identities.length));
  const take = (index: number, same: (row: ResultRow) => boolean) => {
    const match = [...free].find(
      (other) => same(got[other]!) && compatible(expected[index]!, got[other]!)
    );
    if (match === undefined) return false;
    free.delete(match);
    pairs.push([index, match]);
    return true;
  };
  for (let pass = 0; pass < passes; pass++) {
    unpaired = unpaired.filter((index) => {
      const identity = expected[index]!.identities[pass];
      return !isIdentity(identity) || !take(index, (row) => row.identities[pass] === identity);
    });
  }
  for (const index of unpaired) {
    const group = expected[index]!.group;
    if (group === null || !take(index, (row) => row.group === group)) pairs.push([index, null]);
  }
  for (const index of free) pairs.push([null, index]);
  return pairs;
}

function workplaceLinks(expected: Sections, got: Sections) {
  const cui = (rows: Sections) => cuiWithoutVatPrefix(rows.client?.[0]?.values.cui);
  const employer = cui(expected);
  const readEmployer = cui(got);
  const otherEmployer = Boolean(employer && readEmployer && employer !== readEmployer);
  const truth = expected.workplaces ?? [];
  const reading = got.workplaces ?? [];
  const pairs = pairRows(truth, reading, () => !otherEmployer);
  const sites = new Map<number, number>();
  for (const [left, right] of pairs) {
    if (left === null || right === null) continue;
    // A group fallback can count duplicate rows, but their order cannot identify the site of a unit.
    const identities = truth[left]!.identities;
    const allowed = employer && readEmployer ? identities : identities.slice(0, 1);
    if (allowed.some((key, pass) => isIdentity(key) && key === reading[right]!.identities[pass])) {
      sites.set(left, right);
    }
  }
  return { pairs, sites, sameEmployer: Boolean(employer && employer === readEmployer) };
}

export function compareSections(
  expected: Sections,
  got: Sections,
  texts?: ReadonlyMap<string, string>
): Comparison {
  const { pairs, sites, sameEmployer } = workplaceLinks(expected, got);
  const strict = scoreSections(expected, got, pairs, sites);
  if (!sameEmployer || !texts?.size || !pairs.some(([left]) => left === null)) return strict;
  const evidence = evidencePairs(expected.workplaces ?? [], got.workplaces ?? [], pairs, texts);
  if (!evidence.length) return strict;

  const linked = new Map(sites);
  const paired = pairs.filter(
    ([left, right]) =>
      !evidence.some(({ expectedRow, readRow }) => left === expectedRow || right === readRow)
  );
  for (const { expectedRow, readRow } of evidence) {
    paired.push([expectedRow, readRow]);
    linked.set(expectedRow, readRow);
  }
  return {
    ...strict,
    evidenceComparison: { pairs: evidence, ...scoreSections(expected, got, paired, linked) },
  };
}

function scoreSections(
  expected: Sections,
  got: Sections,
  workplaces: [number | null, number | null][],
  sites: Map<number, number>
): Score {
  const readSites = new Set(sites.values());
  const sameSite = (a: ResultRow, b: ResultRow) =>
    a.workplaceIndex != null &&
    b.workplaceIndex != null &&
    sites.get(a.workplaceIndex) === b.workplaceIndex;
  const comparison: Score = {
    unresolvedWorkplaceLinks: {},
    sections: {},
    fields: {},
    totals: noCounts(),
    score: null,
    differences: [],
  };
  const names = [...new Set([...Object.keys(expected), ...Object.keys(got)])];
  for (const section of names) {
    const truth = expected[section] ?? [];
    const reading = got[section] ?? [];
    const counts = (comparison.sections[section] = noCounts());
    const bySite = section === 'fireEquipment' || section === 'fireInstallations';
    const unresolved = (
      row: ResultRow | undefined,
      matched: ReadonlySet<number> | ReadonlyMap<number, number>
    ) =>
      row &&
      (bySite || (section === 'responsiblePersons' && !empty(row.values.workplace))) &&
      (row.workplaceIndex == null || !matched.has(row.workplaceIndex));
    const pairs =
      section === 'workplaces'
        ? workplaces
        : pairRows(truth, reading, bySite ? sameSite : undefined);
    for (const [truthIndex, readIndex] of pairs) {
      const a = truthIndex === null ? undefined : truth[truthIndex];
      const b = readIndex === null ? undefined : reading[readIndex];
      const want = a?.values ?? {};
      const have = b?.values ?? {};
      const unlinked = unresolved(a, sites) || unresolved(b, readSites);
      let countedLink = false;
      for (const field of [...new Set([...Object.keys(want), ...Object.keys(have)])]) {
        let outcome = outcomeOf(want[field], have[field]);
        if (
          field === 'workplace' &&
          (outcome === 'found' || outcome === 'wrong') &&
          a?.workplaceIndex !== undefined &&
          b
        ) {
          outcome = sameSite(a, b) ? 'found' : 'wrong';
        }
        if (!outcome) continue;
        counts[outcome]++;
        comparison.totals[outcome]++;
        (comparison.fields[`${section}.${field}`] ??= noCounts())[outcome]++;
        if (outcome !== 'found') {
          if (unlinked && (bySite || field === 'workplace')) {
            const links = (comparison.unresolvedWorkplaceLinks[section] ??= {
              rows: 0,
              fields: noCounts(),
            });
            if (!countedLink) links.rows++;
            countedLink = true;
            links.fields[outcome]++;
          }
          comparison.differences.push({
            section,
            row: truthIndex ?? readIndex!,
            field,
            outcome,
            expected: want[field] ?? null,
            got: have[field] ?? null,
          });
        }
      }
    }
  }
  comparison.score = scoreOf(comparison.totals);
  return comparison;
}

/** The share of values the reading got right, out of every value either result holds. */
export function scoreOf(counts: Counts): number | null {
  const all = counts.found + counts.missed + counts.wrong + counts.extra;
  return all === 0 ? null : counts.found / all;
}

export function addCounts(into: Counts, more: Counts) {
  for (const outcome of outcomes) into[outcome] += more[outcome];
  return into;
}
