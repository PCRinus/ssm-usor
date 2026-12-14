import { cuiDigits, sameCompany } from './match';
import type { ExistingClient, ProviderIdentity } from './prompts';
import { type FileTriage, sortFiles, type SortingAnswer } from './sorting';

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
  triage: FileTriage;
  core: Range;
  ranges: Range[];
}

function attribution(triage: FileTriage, target: { cui: string | null; name: string | null }) {
  const cui = cuiDigits(triage.companyCui);
  if (cui && target.cui) return cui === target.cui;
  if (triage.companyName && target.name) return sameCompany(triage.companyName, target.name);
  return null;
}

function record(result: Discovered, passage: Finding) {
  const { triage } = passage;
  const previous = result.triage;
  const read =
    triage.kind !== 'training_sheet' &&
    (triage.carriesClientData || triage.kind === 'training_themes');
  const primary = !previous || (read && !previous.carriesClientData) ? triage : previous;
  result.triage = {
    ...primary,
    path: result.path,
    carriesClientData: read || !!previous?.carriesClientData,
  };
  result.purposes = [...new Set([...result.purposes, ...purposesOf(triage)])];
  if (read) result.ranges.push(...passage.ranges);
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
  const flush = async (more: boolean) => {
    if (!batch.length) return;
    const answer = await ask(batch, more);
    const byPath = new Map(answer.files.map((file) => [file.path, file]));
    for (const passage of batch) {
      const triage = byPath.get(passage.path);
      if (triage) {
        const finding = { triage, ranges: passage.ranges, core: passage.core };
        findings[passage.index]!.push(finding);
        record(files[passage.index]!, finding);
      } else missing.add(passage.index);
    }
    batch = [];
    size = 0;
    sent++;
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
        missing.add(index);
        break;
      }
      batch.push(passage);
      size += passage.text.length;
    }
  }
  await flush(false);
  const target = sortFiles(files, identity).company;
  for (const [index, file] of files.entries()) {
    const parts = findings[index]!;
    if (target && parts.length > 1) {
      const owners = parts.map((part) => attribution(part.triage, target));
      if (owners.includes(true) && owners.includes(false)) {
        file.excluded = parts.flatMap((part, at) => (owners[at] === false ? [part.core] : []));
        file.ranges = [];
        file.purposes = [];
        file.triage = null;
        for (const [at, part] of parts.entries()) {
          if (owners[at] === false) continue;
          record(file, { ...part, ranges: [part.core] });
        }
      }
    }
    if (file.triage)
      file.coverage =
        missing.has(index) || file.purposes.includes('illegible') ? 'partial' : 'examined';
    file.ranges = combine(file.ranges);
    file.text = evidenceText(input[index]!.text, file.ranges);
  }
  return { files, sorting: sortFiles(files, identity), incomplete: missing.size > 0 };
}
