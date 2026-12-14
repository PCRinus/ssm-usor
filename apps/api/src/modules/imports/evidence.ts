import type { ImportLibraryPart } from '@ssm-usor/contracts';
import type { Evidence } from '@ssm-usor/import';

import type { ImportObjects, PipelineDeps } from './pipeline';
import { decoder, encoder, folderOf } from './pipeline-files';
import type { ImportFileRow, ImportRow } from './store';

export type Inventory = Record<
  string,
  Evidence & { pages?: { number: number; coverage: Evidence['coverage']; accepted: boolean }[] }
>;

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
  return JSON.parse(decoder.decode(await objects.read(`${folderOf(row)}/evidence.json`)));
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
  ask: () => Promise<T>
): Promise<T> {
  const path = `${folderOf(row)}/${name}.json`;
  const kept = await deps.objects
    .read(path)
    .then((bytes) => JSON.parse(decoder.decode(bytes)) as T)
    .catch(() => null);
  if (kept) return kept;
  const answer = await ask();
  await deps.objects.write(path, encoder.encode(JSON.stringify(answer)), 'application/json');
  return answer;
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
