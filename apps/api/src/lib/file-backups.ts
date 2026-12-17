import { fileBackupMessageSchema } from '@ssm-usor/contracts';
import type { Context } from 'hono';

import { type ApiEnv, isProduction } from './env';
import { later } from './later';

export type EnqueueBackup = (versionId: string) => void;

export function backupProducer(c: Context<ApiEnv>): EnqueueBackup {
  return (versionId) => scheduleFileBackup(c.env, (work) => later(c, work), versionId);
}

export function scheduleFileBackup(
  env: ApiEnv['Bindings'],
  schedule: (work: Promise<unknown>) => void,
  versionId: string | null
) {
  const work = sendFileBackup(env, versionId);
  if (work) schedule(work);
}

export function sendFileBackup(env: ApiEnv['Bindings'], versionId: string | null) {
  const queue = env.FILE_BACKUPS;
  if (!versionId || !isProduction(env) || !queue) return;
  const message = fileBackupMessageSchema.safeParse({ versionId });
  if (!message.success) return;
  return Promise.resolve()
    .then(() => queue.send(message.data))
    .catch(() => {
      console.warn({ event: 'backup_enqueue_failed', versionId });
    });
}
