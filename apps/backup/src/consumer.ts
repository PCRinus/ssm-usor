import { fileBackupMessageSchema } from '@ssm-usor/contracts';
import { discordWebhook } from '@ssm-usor/discord';

import { copyFileBackup } from './copy';
import { r2 } from './r2';
import { BackupIntegrityError } from './storage';
import { BackupRequestError, source, type SupabaseEnv } from './supabase';

interface CopierBindings extends SupabaseEnv {
  FILES: R2Bucket;
  COPIER_TOKEN: string;
  DISCORD_BACKUP_WEBHOOK?: string;
}

async function alertCopier(
  url: string | undefined,
  deadLetter: boolean,
  failures: (string | undefined)[]
) {
  if (!failures.length) return;
  const webhook = discordWebhook(url, {
    what: 'A backup alert',
    async fetcher(input, init) {
      try {
        return await fetch(input, { ...init, redirect: 'manual' });
      } catch {
        // The sender logs the exception message, which can contain the secret URL.
        throw new Error('Webhook request failed');
      }
    },
  });
  if (!webhook.enabled) return;
  const title = deadLetter ? 'Backup retries exhausted' : 'Backup integrity failures';
  const ids = [...new Set(failures.filter((id) => id !== undefined))].slice(0, 10);
  const lines = [`🔴 **${title}**`, `Deliveries: ${failures.length}`];
  if (ids.length) lines.push(`Version IDs: ${ids.join(', ')}`);
  await webhook.send({ content: lines.join('\n') });
}

export default {
  async queue(batch, env) {
    const copier = { ...source(env), store: r2(env.FILES) };
    const deadLetter = batch.queue === 'ssm-usor-backup-dead-letter';
    const failures: (string | undefined)[] = [];
    for (const message of batch.messages) {
      const parsed = fileBackupMessageSchema.safeParse(message.body);
      const versionId = parsed.data?.versionId;
      if (deadLetter) {
        console.error({ event: 'backup_dead_letter', versionId });
        failures.push(versionId);
        message.ack();
        continue;
      }
      try {
        if (!parsed.success) throw new Error('Invalid message');
        const status = await copyFileBackup(parsed.data, copier);
        if (status === 'verified') message.ack();
        else message.retry();
      } catch (error) {
        const mismatch = error instanceof BackupIntegrityError;
        if (mismatch) failures.push(versionId);
        console.error({
          event: mismatch ? 'backup_mismatch' : 'backup_failed',
          versionId,
          status: error instanceof BackupRequestError ? error.status : undefined,
        });
        message.retry();
      }
    }
    await alertCopier(env.DISCORD_BACKUP_WEBHOOK, deadLetter, failures);
  },
} satisfies ExportedHandler<CopierBindings>;
