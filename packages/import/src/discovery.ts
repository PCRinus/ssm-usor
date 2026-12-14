import { sameCompany } from './match';
import type { ExistingClient, ProviderIdentity } from './prompts';
import {
  type Company,
  employerOf,
  type FileTriage,
  sortFiles,
  type SortingAnswer,
} from './sorting';

interface TextFile {
  path: string;
  text: string;
}
type EvidencePurpose = FileTriage['purposes'][number];
export type Coverage = 'examined' | 'partial' | 'unreadable' | 'unexamined';
interface Range {
  start: number;
  end: number;
}
export interface Evidence {
  excluded?: Range[];
  purposes: EvidencePurpose[];
  coverage: Coverage;
  ranges: Range[];
}

interface Passage extends TextFile {
  index: number;
  ranges: Range[];
  core: Range;
}

export const discoveryLimits = {
  passage: 12000,
  context: 600,
  batch: 120000,
  entries: 48,
  batches: 24,
};

export function evidenceText(text: string, ranges: Range[]) {
  return ranges.map(({ start, end }) => text.slice(start, end)).join('\n…\n');
}

function combine(ranges: Range[]) {
  const merged: Range[] = [];
  for (const { start, end } of ranges.sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && last.end >= start) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  return merged;
}

// A merged table may run for pages without repeating the heading or its column names.
function* passages(file: TextFile, index: number): Generator<Passage> {
  const { text } = file;
  const { passage, context } = discoveryLimits;
  let start = 0;
  let table: Range | null = null;
  while (start < text.length) {
    const limit = Math.min(text.length, start + passage);
    const line = limit === text.length ? limit : text.lastIndexOf('\n', limit - 1) + 1;
    const end = line > start + passage / 2 ? line : limit;
    const body = { start: Math.max(0, start - context), end: Math.min(text.length, end + context) };
    const ranges = table && text.startsWith('| ', start) ? combine([table, body]) : [body];
    const path =
      start === 0 && end === text.length ? file.path : `[${index + 1}.${start}] ${file.path}`;
    yield { index, ranges, core: { start, end }, path, text: evidenceText(text, ranges) };
    let offset = start;
    for (const row of text.slice(start, end).split('\n')) {
      if (row.startsWith('| '))
        table ??= {
          start: Math.max(0, offset - context),
          end: offset + Math.min(row.length, context),
        };
      else if (row.trim()) table = null;
      offset += row.length + 1;
    }
    start = end;
  }
}

export function purposesOf(file: FileTriage) {
  const purposes = new Set(file.purposes);
  if (file.kind === 'risk_assessment') purposes.add('risks');
  if (file.domain && file.kind === 'own_instructions') purposes.add(`instructions_${file.domain}`);
  if (file.domain && file.kind === 'training_themes') purposes.add(`themes_${file.domain}`);
  return [...purposes];
}

interface Discovered extends Evidence, TextFile {
  triage: FileTriage | null;
}

interface Finding {
  owner: Company | null;
  triage: FileTriage;
  core: Range;
  ranges: Range[];
}

function attribution(owner: Company | null, target: Company) {
  if (owner?.cui && target.cui) return owner.cui === target.cui;
  if (owner?.name && target.name) return sameCompany(owner.name, target.name);
  return null;
}

export function foreignPassages(owners: readonly (Company | null)[], target: Company | null) {
  const matches = owners.map((owner) => (target ? attribution(owner, target) : null));
  let foreign = matches.find((match) => match !== null) === false;
  return matches.map((match) => {
    if (match !== null) foreign = !match;
    return foreign;
  });
}

function readForClient({ triage }: Finding) {
  return (
    triage.kind !== 'training_sheet' &&
    (triage.carriesClientData || triage.kind === 'training_themes')
  );
}

function summarize(path: string, parts: Finding[]): FileTriage | null {
  const filled = parts.find(readForClient);
  const primary = filled ?? parts[0];
  if (!primary) return null;
  const known = parts.flatMap((part) => (part.owner ? [part.owner] : []));
  const owner = filled?.owner ?? known[0];
  const matching = owner ? known.filter((other) => attribution(other, owner) === true) : [];
  return {
    ...primary.triage,
    path,
    carriesClientData: !!filled,
    companyName: owner?.name ?? matching.find((other) => other.name)?.name ?? null,
    companyCui: owner?.cui ?? matching.find((other) => other.cui)?.cui ?? null,
  };
}

export async function discoverEvidence(
  input: TextFile[],
  identity: { provider: ProviderIdentity; client?: ExistingClient },
  ask: (files: TextFile[], more: boolean) => Promise<SortingAnswer>
) {
  const files = input.map(({ path }): Discovered => ({
    path,
    ranges: [],
    purposes: [],
    coverage: 'unexamined',
    triage: null,
    text: '',
  }));
  const findings = input.map((): Finding[] => []);
  const missing = new Set<number>();
  let batch: Passage[] = [];
  let size = 0;
  let sent = 0;
  let exhausted = false;
  const flush = async (more: boolean) => {
    if (!batch.length) return;
    const answer = await ask(batch, more);
    sent++;
    const byPath = new Map(answer.files.map((file) => [file.path, file]));
    const omitted = batch.filter((part) => !byPath.has(part.path));
    if (omitted.length && sent < discoveryLimits.batches) {
      const retry = await ask(omitted, false);
      sent++;
      for (const file of retry.files) if (!byPath.has(file.path)) byPath.set(file.path, file);
    } else if (omitted.length) exhausted = true;
    for (const passage of batch) {
      const triage = byPath.get(passage.path);
      if (triage) {
        const finding = {
          triage,
          owner: employerOf(triage, identity.provider),
          ranges: passage.ranges,
          core: passage.core,
        };
        findings[passage.index]!.push(finding);
      } else missing.add(passage.index);
    }
    batch = [];
    size = 0;
  };
  for (const [index, file] of input.entries()) {
    if (!file.text.trim()) continue;
    for (const passage of passages(file, index)) {
      if (
        size + passage.text.length > discoveryLimits.batch ||
        batch.length >= discoveryLimits.entries
      )
        await flush(true);
      if (sent >= discoveryLimits.batches) {
        exhausted = true;
        missing.add(index);
        break;
      }
      batch.push(passage);
      size += passage.text.length;
    }
  }
  await flush(false);
  for (const [index, file] of files.entries()) file.triage = summarize(file.path, findings[index]!);
  const target = sortFiles(files, identity).company;
  for (const [index, file] of files.entries()) {
    let parts = findings[index]!;
    const foreign = foreignPassages(
      parts.map((part) => part.owner),
      target
    );
    if (foreign.some(Boolean)) {
      file.excluded = parts.filter((_, at) => foreign[at]).map((part) => part.core);
      parts = parts
        .filter((_, at) => !foreign[at])
        .map((part) => ({ ...part, ranges: [part.core] }));
      if (parts.length) file.triage = summarize(file.path, parts);
    }
    file.purposes = [...new Set(parts.flatMap((part) => purposesOf(part.triage)))];
    if (file.triage)
      file.coverage =
        missing.has(index) || file.purposes.includes('illegible') ? 'partial' : 'examined';
    file.ranges = combine(parts.filter(readForClient).flatMap((part) => part.ranges));
    file.text = evidenceText(input[index]!.text, file.ranges);
  }
  const incomplete = exhausted ? ('budget' as const) : missing.size ? ('missing' as const) : null;
  return { files, sorting: sortFiles(files, identity), incomplete };
}
