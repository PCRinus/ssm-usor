import { foldText } from './match';
import type { ProposedFireEquipment, ProposedFireEquipmentCount, Source } from './proposal';

type ReadEquipment = Omit<ProposedFireEquipment, 'id'>;

// A scanned document is read a page at a time, and its pages are still one document.
const documentOf = (source: Source) => source.file.replace(/\s*\(pagina \d+\)$/, '');

const units = (entry: ReadEquipment) =>
  entry.count !== null && entry.count >= 1 ? entry.count : 1;

const roomCount = (entries: ReadEquipment[]) =>
  new Set(entries.map((entry) => foldText(entry.room ?? '')).filter((room) => room !== '')).size;

const typed = (entry: ReadEquipment) => entry.agent !== null && entry.capacity !== null;

// A name no workplace matches may be a place of its own, so it is not joined to the unnamed.
const placeOf = (entry: ReadEquipment) =>
  entry.workplace.id ?? `?${foldText(entry.workplace.name ?? '')}`;

const keyOf = (entry: ReadEquipment) =>
  JSON.stringify([placeOf(entry), entry.kind, entry.agent, entry.capacity, entry.wheeled]);

function sourcesOf(entries: ReadEquipment[]) {
  const sources: Source[] = [];
  for (const source of entries.flatMap((entry) => entry.sources)) {
    if (!sources.some((known) => known.file === source.file && known.quote === source.quote)) {
      sources.push(source);
    }
  }
  return sources;
}

function groupsAtWorkplaces<T extends ReadEquipment>(counted: T[]) {
  const typedGroups = new Map<string, Map<string, ReadEquipment>>();
  for (const entry of counted) {
    if (entry.kind !== 'extinguisher' || !typed(entry)) continue;
    const at = typedGroups.get(placeOf(entry)) ?? new Map<string, ReadEquipment>();
    if (!at.has(keyOf(entry))) at.set(keyOf(entry), entry);
    typedGroups.set(placeOf(entry), at);
  }
  // "Stingătoare cu pulbere" in a decision beside "P6" in the list of means is the same means
  // once the workplace has one type of extinguisher; with several, which one it is stays unknown.
  const groupKey = (entry: ReadEquipment) => {
    const at = typedGroups.get(placeOf(entry));
    if (entry.kind !== 'extinguisher' || typed(entry) || at?.size !== 1) return keyOf(entry);
    const [key, group] = [...at][0]!;
    const fits =
      (entry.agent === null || entry.agent === group.agent) &&
      (entry.capacity === null || entry.capacity === group.capacity) &&
      entry.wheeled === group.wheeled;
    return fits ? key : keyOf(entry);
  };
  const groups = new Map<string, T[]>();
  for (const entry of counted) {
    const key = groupKey(entry);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }

  return groups.values();
}

type ReviewedEquipment = ProposedFireEquipment & {
  siteConfirmed: boolean;
  address: string | null;
};

function namesSite(entry: ReviewedEquipment) {
  const labels = [entry.workplace.name, entry.address]
    .map((value) => foldText(value ?? ''))
    .filter(Boolean);
  return entry.sources.some((source) => {
    const quote = ' ' + foldText(source.quote) + ' ';
    return labels.some((label) => quote.includes(' ' + label + ' '));
  });
}

function byDocument<T extends ReadEquipment>(entries: T[]) {
  const groups = new Map<string, T[]>();
  for (const entry of entries) {
    const file = documentOf(entry.sources[0]!);
    const group = groups.get(file) ?? [];
    group.push(entry);
    groups.set(file, group);
  }
  return groups;
}

const totalUnits = (entries: ReadEquipment[]) =>
  entries.reduce((sum, entry) => sum + units(entry), 0);

function compatible(a: ReadEquipment, b: ReadEquipment) {
  if (a.kind !== b.kind || a.wheeled !== b.wheeled) return false;
  if (a.kind !== 'extinguisher') return a.agent === b.agent && a.capacity === b.capacity;
  return (
    (a.agent === null || b.agent === null || a.agent === b.agent) &&
    (a.capacity === null || b.capacity === null || a.capacity === b.capacity)
  );
}

function documentTotals(entries: ReviewedEquipment[]) {
  const groups = new Map<string, ReviewedEquipment[]>();
  for (const entry of entries) {
    const key = JSON.stringify([
      documentOf(entry.sources[0]!),
      placeOf(entry),
      entry.kind,
      entry.wheeled,
    ]);
    const rows = groups.get(key) ?? [];
    rows.push(entry);
    groups.set(key, rows);
  }
  return [...groups.values()].flatMap((rows) => {
    const types = new Map<string, ReviewedEquipment[]>();
    for (const row of rows) {
      const key = keyOf(row);
      const group = types.get(key) ?? [];
      group.push(row);
      types.set(key, group);
    }
    const totals = [...types.values()].map((group) => ({
      type: group[0]!,
      rows: group,
      total: totalUnits(group),
    }));
    return totals.map(({ type, rows, total }) => ({
      total,
      file: documentOf(type.sources[0]!),
      rows,
      type,
      inventory: totals,
    }));
  });
}

type Count = ReturnType<typeof documentTotals>[number];

const fittingTotal = (list: Count['inventory'], type: ReviewedEquipment) =>
  list.reduce((sum, item) => (compatible(item.type, type) ? sum + item.total : sum), 0);

// A powder total can be split between several sizes. The greater of the two known
// counts for each size must fit in the shared total, with unknown sizes filling the gaps.
function sameMix(a: Count, b: Count) {
  if (a.type.kind !== 'extinguisher') return false;
  const combined = [...a.inventory, ...b.inventory];
  return combined.some(({ type }) => {
    if (typed(type) || !compatible(type, a.type) || !compatible(type, b.type)) return false;
    const total = fittingTotal(a.inventory, type);
    if (total !== fittingTotal(b.inventory, type)) return false;
    const minimum = new Map<string, number>();
    for (const entry of combined) {
      if (!compatible(entry.type, type) || !typed(entry.type)) continue;
      const key = JSON.stringify([entry.type.agent, entry.type.capacity]);
      minimum.set(key, Math.max(minimum.get(key) ?? 0, entry.total));
    }
    return [...minimum.values()].reduce((sum, n) => sum + n, 0) <= total;
  });
}

function equalCount(a: Count, b: Count) {
  return (
    (a.type.agent === b.type.agent && a.type.capacity === b.type.capacity && a.total === b.total) ||
    fittingTotal(a.inventory, b.type) === fittingTotal(b.inventory, a.type) ||
    sameMix(a, b)
  );
}

export function equipmentConflicts(
  entries: ReviewedEquipment[],
  omitted: ReviewedEquipment[] = []
) {
  const conflicts = new Map<string, 'count' | 'workplace'>();
  const active = new Set(entries);
  const check = (evidence: ReviewedEquipment[]) => {
    const totals = documentTotals(evidence).filter((count) =>
      count.rows.some((row) => active.has(row))
    );
    for (const current of totals) {
      const others = totals.filter(
        (other) => current.file !== other.file && compatible(current.type, other.type)
      );
      if (others.some((other) => placeOf(other.type) === placeOf(current.type))) {
        for (const row of current.rows) if (active.has(row)) conflicts.set(row.id, 'count');
      } else if (others.some((other) => equalCount(current, other))) {
        for (const row of current.rows) {
          if (active.has(row) && !row.siteConfirmed && !row.room?.trim() && !namesSite(row))
            conflicts.set(row.id, 'workplace');
        }
      }
    }
  };
  check(entries);
  // Excluding one repeat must not silently settle the other rows in the same list.
  if (omitted.length) check([...entries, ...omitted]);
  return conflicts;
}

// Each file states a workplace's count once, so files are compared, never added: which file is
// current is the specialist's knowledge (ADR 041).
export function countedOnce(read: ReadEquipment[]): {
  fireEquipment: ProposedFireEquipment[];
  fireEquipmentCounts: ProposedFireEquipmentCount[];
} {
  // Another company's passages state nothing of this client's means.
  const counted = read.filter((entry) => entry.otherCompanyName === null);
  const dropped = new Set<ReadEquipment>();
  const choices: {
    first: ReadEquipment;
    options: { total: number; documents: ReadEquipment[][] }[];
  }[] = [];
  for (const entries of groupsAtWorkplaces(counted)) {
    const documents = byDocument(entries);
    if (documents.size < 2) continue;
    const options: { total: number; documents: ReadEquipment[][] }[] = [];
    for (const documentEntries of documents.values()) {
      const total = totalUnits(documentEntries);
      const known = options.find((option) => option.total === total);
      if (known) known.documents.push(documentEntries);
      else options.push({ total, documents: [documentEntries] });
    }
    for (const option of options) {
      const kept = option.documents.reduce((best, documentEntries) =>
        roomCount(documentEntries) > roomCount(best) ? documentEntries : best
      );
      for (const documentEntries of option.documents) {
        if (documentEntries !== kept) for (const entry of documentEntries) dropped.add(entry);
      }
      option.documents = [kept, ...option.documents.filter((each) => each !== kept)];
    }
    if (options.length > 1) {
      choices.push({ first: entries.find(typed) ?? entries[0]!, options });
    }
  }

  const ids = new Map<ReadEquipment, string>();
  const fireEquipment = read
    .filter((entry) => !dropped.has(entry))
    .map((entry, index) => {
      const id = `equipment-${index + 1}`;
      ids.set(entry, id);
      return { id, ...entry };
    });
  const fireEquipmentCounts = choices.map(({ first, options }, index) => ({
    id: `count-${index + 1}`,
    workplace: first.workplace,
    kind: first.kind,
    agent: first.agent,
    capacity: first.capacity,
    wheeled: first.wheeled,
    options: options.map((option) => ({
      total: option.total,
      sources: sourcesOf(option.documents.flat()),
      equipmentIds: option.documents[0]!.map((entry) => ids.get(entry)!),
    })),
  }));
  return { fireEquipment, fireEquipmentCounts };
}
