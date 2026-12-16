import { fileBackupMessageSchema } from '@ssm-usor/contracts';

import { copyFileBackup } from './copy';
import { r2 } from './r2';
import { BackupIntegrityError } from './storage';
import { BackupRequestError, source, type SupabaseEnv } from './supabase';

interface CopierBindings extends SupabaseEnv {
  FILES: R2Bucket;
  COPIER_TOKEN: string;
}

export default {
  async queue(batch, env) {
    const copier = { ...source(env), store: r2(env.FILES) };
    for (const message of batch.messages) {
      const parsed = fileBackupMessageSchema.safeParse(message.body);
      if (batch.queue === 'ssm-usor-backup-dead-letter') {
        console.error({ event: 'backup_dead_letter', versionId: parsed.data?.versionId });
        message.ack();
        continue;
      }
      try {
        if (!parsed.success) throw new Error('Invalid message');
        const status = await copyFileBackup(parsed.data, copier);
        if (status === 'verified') message.ack();
        else message.retry();
      } catch (error) {
        console.error({
          event: error instanceof BackupIntegrityError ? 'backup_mismatch' : 'backup_failed',
          versionId: parsed.data?.versionId,
          status: error instanceof BackupRequestError ? error.status : undefined,
        });
        message.retry();
      }
    }
  },
} satisfies ExportedHandler<CopierBindings>;
