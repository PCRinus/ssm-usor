import { z } from 'zod';

import { companyWords, foldText, sameCompany } from './match';
import { type ExistingClient, type ProviderIdentity, sourceId } from './prompts';
import {
  type Company,
  employerOf,
  type FileTriage,
  fileTriageSchema,
  sortFiles,
  type SortingAnswer,
} from './sorting';

interface TextFile {
  path: string;
  text: string;
}
const coverageSchema = z.enum(['examined', 'partial', 'unreadable', 'unexamined']);
export type Coverage = z.infer<typeof coverageSchema>;
const rangeSchema = z.object({ start: z.number(), end: z.number() });
type Range = z.infer<typeof rangeSchema>;
export const evidenceSchema = z.object({
  excluded: z.array(rangeSchema).optional(),
  riskRanges: z.array(rangeSchema).optional(),
  purposes: fileTriageSchema.shape.purposes,
  coverage: coverageSchema,
  ranges: z.array(rangeSchema),
});
export type Evidence = z.infer<typeof evidenceSchema>;

export interface DiscoveryInput extends TextFile {
  passageId: string;
}

interface Passage extends DiscoveryInput {
  blocks: Range[];
  table: Range | null;
  index: number;
  ranges: Range[];
  core: Range;
}

export const discoveryLimits = {
  passage: 12000,
  block: 1500,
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

function blocksOf(text: string, body: Range) {
  const size = discoveryLimits.block;
  const blocks: Range[] = [];
  if (body.end - body.start <= size * 2) return blocks;
  let start = body.start;
  while (start < body.end) {
    const limit = Math.min(body.end, start + size);
    const line = limit === body.end ? limit : text.lastIndexOf('\n', limit - 1) + 1;
    const end = line > start + size / 2 ? line : limit;
    blocks.push({ start, end });
    start = end;
  }
  return blocks;
}

function tableHeader(text: string, core: Range, block: Range): Range | null {
  let first = block.start;
  if (first <= core.start || !text.startsWith('| ', first)) return null;
  while (first > core.start + 1) {
    const previous = text.lastIndexOf('\n', first - 2) + 1;
    if (previous < core.start || !text.startsWith('| ', previous)) break;
    first = previous;
  }
  if (first === block.start) return null;
  return {
    start: Math.max(core.start, first - discoveryLimits.context),
    end: Math.min(block.end, first + discoveryLimits.context),
  };
}

function clientRanges(part: Passage, ids: string[], text: string) {
  if (!ids.length) return part.ranges;
  const ranges: Range[] = [];
  for (const raw of new Set(ids)) {
    const id = raw.trim().replace(/^\[(B\d+)\]$/u, '$1');
    const block = part.blocks.find((_, i) => id === 'B' + (i + 1));
    if (!block) return part.ranges;
    const header = tableHeader(text, part.core, block);
    if (header) ranges.push(header);
    ranges.push({
      start: Math.max(part.blocks[0]!.start, block.start - discoveryLimits.context),
      end: Math.min(part.blocks.at(-1)!.end, block.end + discoveryLimits.context),
    });
  }
  if (part.table) ranges.push(part.table);
  return ranges;
}

// A merged table may run for pages without repeating the heading or its column names.
function* passages(file: TextFile, index: number): Generator<Omit<Passage, 'passageId'>> {
  const { text } = file;
  const { passage, context } = discoveryLimits;
  let start = 0;
  let table: Range | null = null;
  while (start < text.length) {
    const limit = Math.min(text.length, start + passage);
    const line = limit === text.length ? limit : text.lastIndexOf('\n', limit - 1) + 1;
    const end = line > start + passage / 2 ? line : limit;
    const body = { start: Math.max(0, start - context), end: Math.min(text.length, end + context) };
    const header = table && text.startsWith('| ', start) ? table : null;
    const ranges = header ? combine([header, body]) : [body];
    const blocks = blocksOf(text, body);
    const marked = blocks
      .map(({ start, end }, i) => '[B' + (i + 1) + ']\n' + text.slice(start, end))
      .join('\n');
    const prefix = header ? text.slice(header.start, Math.min(header.end, body.start)) : '';
    yield {
      index,
      ranges,
      blocks,
      table: header,
      core: { start, end },
      path: file.path,
      text: marked ? (prefix ? prefix + '\n…\n' : '') + marked : evidenceText(text, ranges),
    };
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

const containsWords = (text: string, words: string) =>
  (' ' + foldText(text) + ' ').includes(' ' + words + ' ');

type PrintedName = { name: string; words: string };
type PrintedEmployers = { current: PrintedName | null; byCui: Map<string, PrintedName> };

// A folder label may be the only company name visible to the next sorting request.
function passageEmployer(
  owner: Company | null,
  passage: Passage,
  text: string,
  employers: PrintedEmployers
) {
  if (!owner) return null;
  const label = foldText(owner.name ?? '');
  const known = owner.cui ? employers.byCui.get(owner.cui) : undefined;
  if (known && (!label || known.words.split(' ').includes(label))) {
    employers.current = known;
    return { ...owner, name: known.name };
  }
  if (
    !owner.cui &&
    employers.current?.words.split(' ').includes(label) &&
    containsWords(passage.path, label) &&
    !containsWords(evidenceText(text, passage.ranges), label)
  )
    return null;

  const words = owner.name ? companyWords(owner.name).join(' ') : '';
  if (
    owner.name &&
    (words === employers.current?.words ||
      words === known?.words ||
      (words.includes(' ') &&
        containsWords(text.slice(passage.core.start, passage.core.end), words)))
  ) {
    employers.current = { name: owner.name, words };
    if (owner.cui) employers.byCui.set(owner.cui, employers.current);
  } else employers.current = null;
  return owner;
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

function hasClientFacts({ triage }: Finding) {
  return (
    triage.kind !== 'training_sheet' &&
    (triage.carriesClientData || triage.kind === 'training_themes')
  );
}

function readForClient(part: Finding) {
  return (
    hasClientFacts(part) ||
    (part.triage.kind !== 'training_sheet' && part.triage.purposes.includes('illegible'))
  );
}

function summarize(path: string, parts: Finding[]): FileTriage | null {
  const filled = parts.find(hasClientFacts) ?? parts.find(readForClient);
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

// A block can identify the post while the quantities sit many rows later. Keep
// the rows of a client record together even when the sorter selected just its heading.
function recordTables(text: string, triage: FileTriage | null, parts: Finding[]) {
  if (
    !triage?.carriesClientData ||
    !['decision', 'contract', 'other', 'training_themes', 'fire_safety_document'].includes(
      triage.kind
    )
  )
    return [];
  const tables: Range[] = [];
  for (const { core, triage: local } of parts) {
    if (local.kind === 'training_sheet') continue;
    const body = text.slice(core.start, core.end);
    for (const rows of body.matchAll(/(?:^\| [^\n]*(?:\n|$))+/gmu)) {
      const start = core.start + rows.index;
      tables.push({
        start: Math.max(core.start, start - discoveryLimits.context),
        end: Math.min(core.end, start + rows[0].length + discoveryLimits.context),
      });
    }
  }
  return tables;
}

function uniqueAnswers(answer: SortingAnswer) {
  const unique = new Map<string, SortingAnswer['files'][number] | null>();
  for (const file of answer.files) {
    const id = sourceId(file.passageId);
    unique.set(id, unique.has(id) ? null : file);
  }
  return unique;
}

const discoveryBatchConcurrency = 4;

async function runConcurrent<T>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  const workerCount = Math.min(concurrency, items.length);
  let next = 0;
  let failed = false;
  let firstError: unknown;
  await Promise.allSettled(
    Array.from({ length: workerCount }, async () => {
      while (!failed) {
        const index = next++;
        if (index >= items.length) return;
        try {
          await fn(items[index]!, index);
        } catch (error) {
          if (!failed) {
            failed = true;
            firstError = error;
          }
          return;
        }
      }
    })
  );
  if (failed) throw firstError;
}

export async function discoverEvidence(
  input: TextFile[],
  identity: { provider: ProviderIdentity; client?: ExistingClient },
  ask: (files: DiscoveryInput[], more: boolean) => Promise<SortingAnswer>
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
  const employers: PrintedEmployers[] = input.map(() => ({ current: null, byCui: new Map() }));
  const missing = new Set<number>();

  const allBatches: Passage[][] = [];
  let current: Passage[] = [];
  let size = 0;
  let nextId = 1;
  let exhausted = false;
  for (const [index, file] of input.entries()) {
    if (!file.text.trim()) continue;
    for (const segment of passages(file, index)) {
      const passage = { ...segment, passageId: 'P' + nextId++ };
      if (
        current.length > 0 &&
        (size + passage.text.length > discoveryLimits.batch ||
          current.length >= discoveryLimits.entries)
      ) {
        allBatches.push(current);
        current = [];
        size = 0;
        if (allBatches.length >= discoveryLimits.batches) {
          exhausted = true;
          missing.add(index);
          break;
        }
      }
      current.push(passage);
      size += passage.text.length;
    }
    if (exhausted) break;
  }
  if (!exhausted && current.length > 0) allBatches.push(current);

  const batchResults = new Array<Map<string, SortingAnswer['files'][number] | null>>(
    allBatches.length
  );
  await runConcurrent(allBatches, discoveryBatchConcurrency, async (batch, batchIndex) => {
    const answer = await ask(batch, batchIndex < allBatches.length - 1);
    batchResults[batchIndex] = uniqueAnswers(answer);
  });

  const retries: { batchIndex: number; omitted: Passage[] }[] = [];
  for (let batchIndex = 0; batchIndex < allBatches.length; batchIndex++) {
    const byId = batchResults[batchIndex]!;
    const omitted = allBatches[batchIndex]!.filter((part) => !byId.get(part.passageId));
    if (omitted.length > 0) retries.push({ batchIndex, omitted });
  }
  const retryBudget = Math.max(0, discoveryLimits.batches - allBatches.length);
  if (retries.length > retryBudget) exhausted = true;
  await runConcurrent(retries.slice(0, retryBudget), discoveryBatchConcurrency, async (job) => {
    const retry = await ask(job.omitted, false);
    const retried = uniqueAnswers(retry);
    const byId = batchResults[job.batchIndex]!;
    for (const { passageId } of job.omitted) {
      byId.set(passageId, retried.get(passageId) ?? null);
    }
  });

  for (let batchIndex = 0; batchIndex < allBatches.length; batchIndex++) {
    const batch = allBatches[batchIndex]!;
    const byId = batchResults[batchIndex]!;
    for (const passage of batch) {
      const match = byId.get(passage.passageId);
      if (match) {
        const triage = fileTriageSchema.parse({ ...match, path: passage.path });
        const text = input[passage.index]!.text;
        findings[passage.index]!.push({
          triage,
          owner: passageEmployer(
            employerOf(triage, identity.provider),
            passage,
            text,
            employers[passage.index]!
          ),
          ranges: clientRanges(passage, match.clientBlocks, text),
          core: passage.core,
        });
      } else missing.add(passage.index);
    }
  }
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
        .map((part) => ({
          ...part,
          ranges: part.ranges
            .map((r) => ({
              start: Math.max(part.core.start, r.start),
              end: Math.min(part.core.end, r.end),
            }))
            .filter((r) => r.start < r.end),
        }));
      if (parts.length) file.triage = summarize(file.path, parts);
    }
    file.purposes = [...new Set(parts.flatMap((part) => purposesOf(part.triage)))];
    if (
      file.purposes.includes('risks') &&
      !parts.some((p) => p.triage.kind === 'risk_assessment')
    ) {
      file.riskRanges = combine(
        parts.flatMap(({ core, triage }, i) => {
          if (!triage.purposes.includes('risks')) return [];
          const before = parts[i - 1]?.core;
          const after = parts[i + 1]?.core;
          return [
            {
              start: before?.end === core.start ? before.start : core.start,
              end: after?.start === core.end ? after.end : core.end,
            },
          ];
        })
      );
    }
    if (file.triage)
      file.coverage =
        missing.has(index) || file.purposes.includes('illegible') ? 'partial' : 'examined';
    file.ranges = combine([
      ...parts.filter(readForClient).flatMap((part) => part.ranges),
      ...recordTables(input[index]!.text, file.triage, parts),
    ]);
    file.text = evidenceText(input[index]!.text, file.ranges);
  }
  const incomplete = exhausted ? ('budget' as const) : missing.size ? ('missing' as const) : null;
  return { files, sorting: sortFiles(files, identity), incomplete };
}
