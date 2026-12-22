import {
  discoveryLimits,
  type ExistingClient,
  type ProviderIdentity,
  type Reading,
  readingAnswer,
  readingMessages,
  readingModel,
  sourceId,
} from '@ssm-usor/import';

import { sha256 } from '../../lib/hash';
import { readBatches } from './evidence';
import { ask, type PipelineDeps, readingOutputTokens } from './pipeline';
import { encoder } from './pipeline-files';
import type { ImportRow } from './store';

export const maxReadingCharacters = 600_000;

interface TextFile {
  path: string;
  text: string;
}
interface Fragment extends TextFile {
  id: string;
  tableContext?: string;
}

function continuedTable(text: string, start: number) {
  if (!start || text[start - 1] !== '\n' || !text.startsWith('| ', start)) return undefined;
  let first = start;
  while (first > 1) {
    const previous = text.lastIndexOf('\n', first - 2) + 1;
    if (!text.startsWith('| ', previous)) break;
    first = previous;
  }
  if (first === start) return undefined;
  const heading = first > 1 ? text.lastIndexOf('\n', first - 2) + 1 : 0;
  const context = text.slice(
    Math.max(first - discoveryLimits.context, heading),
    Math.min(first + discoveryLimits.context, text.indexOf('\n', first))
  );
  return (
    'Repeated table context only. Do not count as another row:\n' + context + '\nContinuation:\n'
  );
}

// Keep whole documents together where possible. Overlap here would double-count
// equipment on rows repeated across two readings of the same file.
export function clientBatches(files: TextFile[]) {
  const batches: Fragment[][] = [];
  let batch: Fragment[] = [];
  let size = 0;
  let serial = 0;
  for (const { path, text } of files) {
    for (let start = 0; start < text.length;) {
      if (size + text.length - start > maxReadingCharacters && batch.length) {
        batches.push(batch);
        batch = [];
        size = 0;
      }
      const tableContext = continuedTable(text, start);
      const contextSize = tableContext?.length ?? 0;
      let end = Math.min(text.length, start + maxReadingCharacters - contextSize);
      if (end < text.length) {
        const line = text.lastIndexOf('\n', end - 1) + 1;
        const word = text.lastIndexOf(' ', end - 1) + 1;
        if (line > start + maxReadingCharacters / 2) end = line;
        else if (word > start + maxReadingCharacters / 2) end = word;
        else if (text.charCodeAt(end) >= 0xdc00 && text.charCodeAt(end) <= 0xdfff) end--;
      }
      batch.push({ id: 'S' + ++serial, path, tableContext, text: text.slice(start, end) });
      size += end - start + contextSize;
      start = end;
    }
  }
  if (batch.length) batches.push(batch);
  return batches;
}

export function restoreSources(reading: Reading, batch: Fragment[]) {
  const names = new Map(batch.map((f) => [f.id, f.path]));
  function restore(source: { file: string }) {
    source.file = names.get(sourceId(source.file)) ?? '';
  }
  for (const source of [
    ...reading.facts,
    ...reading.workplaces,
    ...reading.workplaceFacts,
    ...reading.workplaceSuggestions.flatMap((s) => s.sources),
    ...reading.jobPositions,
    ...reading.jobPositionFacts,
    ...reading.responsiblePersons,
    ...reading.responsiblePersons.flatMap((p) => p.roles),
    ...reading.fireEquipment,
    ...reading.fireInstallations,
    ...reading.substances,
    ...reading.protectiveEquipment,
    ...reading.employees,
  ])
    restore(source);
  return reading;
}

export async function readClientText(
  deps: PipelineDeps,
  row: ImportRow,
  identity: { provider: ProviderIdentity; client?: ExistingClient },
  files: TextFile[]
) {
  const batches = clientBatches(files);
  const requests = await Promise.all(
    batches.map(async (batch) => {
      const messages = readingMessages({
        ...identity,
        target: row.company_name ?? undefined,
        files: batch.map(({ id, path, text, tableContext }) => ({
          id,
          path,
          text: (tableContext ?? '') + text,
        })),
      });
      const name =
        batches.length === 1
          ? null
          : 'client-' +
            (await sha256(
              encoder.encode(JSON.stringify([readingModel, readingAnswer.jsonSchema, messages]))
            ));
      return {
        name,
        format: readingAnswer,
        ask: () =>
          ask(deps, row, null, 'reading', {
            model: readingModel,
            messages,
            answer: readingAnswer,
            reasoningEffort: 'medium',
            maxCompletionTokens: readingOutputTokens,
          }),
      };
    })
  );
  const answers = await readBatches(deps, row, requests, {
    type: 'read',
    importId: row.id,
    waits: 0,
  });
  return answers?.map((answer, index) => restoreSources(answer, batches[index]!)) ?? null;
}
