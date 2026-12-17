import { type FileBackupMessage, fileBackupMessageSchema } from '@ssm-usor/contracts';
import { z } from 'zod';

import { copyDatabase, type CopyEnv, leaseRequestMs } from './supabase';

export interface DispatcherBindings extends CopyEnv {
  FILE_BACKUPS: Queue<FileBackupMessage>;
}

const due = z.array(z.object({ version_id: z.uuid() })).max(100);

export async function dispatchCopies(env: DispatcherBindings) {
  const db = copyDatabase(env);
  const rows = due.parse(
    await db.rpc('dispatch_file_backups', { p_limit: 100 }, AbortSignal.timeout(leaseRequestMs))
  );
  if (rows.length) {
    await env.FILE_BACKUPS.sendBatch(
      rows.map(({ version_id }) => ({
        body: fileBackupMessageSchema.parse({ versionId: version_id }),
        contentType: 'json' as const,
      }))
    );
  }
}
