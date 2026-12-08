import { adminClient } from '../../lib/admin-db';
import type { ApiEnv } from '../../lib/env';
import { adminFileStore } from '../../lib/files';

export type IdPhotoDeletionDeps = {
  due(): Promise<{ statementId: string; path: string }[]>;
  removeObjects(paths: string[]): Promise<void>;
  markDeleted(statementId: string, at: Date): Promise<void>;
  now(): Date;
};

/**
 * ADR 050: an ID photo goes once the ITM approves the dossier, when the case ends with no dossier
 * sent, or 30 days after its statement was voided or abandoned. The object goes before the row
 * forgets it, so a removal that failed is due again the next day.
 */
export async function deleteDueIdPhotos(deps: IdPhotoDeletionDeps) {
  const due = await deps.due();
  let deleted = 0;
  for (let start = 0; start < due.length; start += 100) {
    const batch = due.slice(start, start + 100);
    try {
      await deps.removeObjects(batch.map(({ path }) => path));
    } catch {
      console.error(`${batch.length} ID photos could not be removed; they are due again tomorrow.`);
      continue;
    }
    for (const { statementId } of batch) {
      try {
        await deps.markDeleted(statementId, deps.now());
        deleted++;
      } catch {
        console.error(`The ID photo of statement ${statementId} is removed but not marked.`);
      }
    }
  }
  return { due: due.length, deleted };
}

export function idPhotoDeletionDeps(env: ApiEnv['Bindings']): IdPhotoDeletionDeps {
  const db = adminClient(env);
  const files = adminFileStore(env);
  return {
    async due() {
      const { data, error } = await db.rpc('work_accident_id_photos_due', {});
      if (error) throw new Error(`ID photos due: ${error.code ?? 'no code'}`);
      return data.map((row) => ({ statementId: row.statement_id, path: row.id_photo_path }));
    },
    removeObjects: (paths) => files.removeStatementObjects(paths),
    async markDeleted(statementId, at) {
      const { error } = await db
        .from('work_accident_statements')
        .update({ id_photo_path: null, id_photo_deleted_at: at.toISOString() })
        .eq('id', statementId)
        .not('id_photo_path', 'is', null);
      if (error) throw new Error(`Mark ID photo deleted: ${error.code ?? 'no code'}`);
    },
    now: () => new Date(),
  };
}

export async function scheduledIdPhotoDeletion(env: ApiEnv['Bindings']) {
  try {
    const result = await deleteDueIdPhotos(idPhotoDeletionDeps(env));
    if (result.due > 0) console.log(`ID photos: ${result.deleted} of ${result.due} deleted.`);
  } catch (error) {
    console.error(
      `ID photo deletion failed: ${error instanceof Error ? error.message : 'unknown'}`
    );
  }
}
