import { fileBackupMessageSchema } from '@ssm-usor/contracts';

import { type ApiEnv, isProduction } from './env';

export async function sendFileBackup(env: ApiEnv['Bindings'], versionId: string) {
  if (!isProduction(env) || !env.FILE_BACKUPS) return;
  const message = fileBackupMessageSchema.safeParse({ versionId });
  if (!message.success) return;
  try {
    await env.FILE_BACKUPS.send(message.data);
  } catch {
    console.warn({ event: 'backup_enqueue_failed', versionId });
  }
}
