import type { ImportLibraryPart } from '@ssm-usor/contracts';
import { type AnswerFormat, type Evidence, evidenceSchema } from '@ssm-usor/import';
import { z } from 'zod';

import type { ImportMessage } from '../../lib/env';
import { type ImportObjects, type PipelineDeps, requireQueue } from './pipeline';
import { decoder, encoder, folderOf } from './pipeline-files';
import type { ImportFileRow, ImportRow } from './store';

const inventorySchema = z.record(
  z.string(),
  evidenceSchema.extend({
    pages: z
      .array(
        z.object({
          number: z.number(),
          coverage: evidenceSchema.shape.coverage,
          accepted: z.boolean(),
        })
      )
      .optional(),
  })
);
export type Inventory = z.infer<typeof inventorySchema>;

export async function keepEvidence(
  objects: Pick<ImportObjects, 'write'>,
  row: ImportRow,
  inventory: Inventory
) {
  await objects.write(
    `${folderOf(row)}/evidence.json`,
    encoder.encode(JSON.stringify(inventory)),
    'application/json'
  );
}

export async function loadEvidence(
  objects: Pick<ImportObjects, 'read'>,
  row: Pick<ImportRow, 'id' | 'organization_id'>
): Promise<Inventory> {
  return inventorySchema.parse(
    JSON.parse(decoder.decode(await objects.read(`${folderOf(row)}/evidence.json`)))
  );
}

export function serves(
  file: Pick<ImportFileRow, 'id' | 'state'>,
  inventory: Inventory,
  part: ImportLibraryPart | 'themes_ssm' | 'themes_su'
) {
  return (
    (file.state === 'read' || file.state === 'set_aside') &&
    inventory[file.id]?.purposes.includes(part === 'risk_evaluations' ? 'risks' : part)
  );
}

export async function keptAnswer<T>(
  deps: PipelineDeps,
  row: ImportRow,
  name: string,
  format: AnswerFormat<T>,
  ask: () => Promise<T>
): Promise<T> {
  const path = `${folderOf(row)}/${name}.json`;
  const kept = await deps.objects
    .read(path)
    .then((bytes) => format.parseKept(JSON.parse(decoder.decode(bytes))))
    .catch(async (error: unknown) => {
      // A transient read failure must not turn a paid answer into a cache miss.
      if ((await deps.objects.list(folderOf(row), `${name}.json`)).includes(name + '.json'))
        throw error;
      return null;
    });
  if (kept) return kept;
  const answer = await ask();
  await deps.objects.write(path, encoder.encode(JSON.stringify(answer)), 'application/json');
  return answer;
}

// One long model call can take most of a queue delivery. Reuse earlier answers
// when the next delivery resumes, including after a failed queue send.
export async function readBatches<T>(
  deps: PipelineDeps,
  row: ImportRow,
  batches: { name: string | null; format: AnswerFormat<T>; ask: () => Promise<T> }[],
  resume: ImportMessage
) {
  const answers: T[] = [];
  let requested = false;
  for (const batch of batches) {
    if (requested) {
      await requireQueue(deps).send(resume);
      return null;
    }
    const ask = () => {
      requested = true;
      return batch.ask();
    };
    answers.push(
      batch.name === null ? await ask() : await keptAnswer(deps, row, batch.name, batch.format, ask)
    );
  }
  return answers;
}

// The exclusions refer to prepared text, before Word's numbering is expanded. Masking keeps row offsets intact.
export function scopedText(text: string, excluded: Evidence['excluded'] = []) {
  let result = '';
  let from = 0;
  for (const { start, end } of excluded) {
    result += text.slice(from, start) + text.slice(start, end).replace(/[^\n]/g, ' ');
    from = end;
  }
  return result + text.slice(from);
}
