import { fileBackupMessageSchema } from '@ssm-usor/contracts';

import { backupWebhook } from './alerts';
import { copyFileBackup } from './copy';
import { dispatchCopies, type DispatcherBindings } from './dispatcher';
import { r2 } from './r2';
import { deliverRetirements, type RetirementBindings } from './retirements';
import { BackupIntegrityError } from './storage';
import { BackupRequestError, source } from './supabase';

interface CopierBindings extends DispatcherBindings, RetirementBindings {
  COPIER_TOKEN: string;
  DISCORD_BACKUP_WEBHOOK?: string;
}

async function alertCopier(
  url: string | undefined,
  deadLetter: boolean,
  failures: (string | undefined)[]
) {
  if (!failures.length) return;
  const webhook = backupWebhook(url, 'A backup alert');
  if (!webhook.enabled) return;
  const title = deadLetter ? 'Backup retries exhausted' : 'Backup integrity failures';
  const ids = [...new Set(failures.filter((id) => id !== undefined))].slice(0, 10);
  const lines = [`🔴 **${title}**`, `Deliveries: ${failures.length}`];
  if (ids.length) lines.push(`Version IDs: ${ids.join(', ')}`);
  await webhook.send({ content: lines.join('\n') });
}

export default {
  async scheduled(_event, env) {
    const results = await Promise.allSettled([dispatchCopies(env), deliverRetirements(env)]);
    const [dispatch] = results;
    if (dispatch.status === 'rejected') {
      console.error({
        event: 'dispatch_failed',
        status: dispatch.reason instanceof BackupRequestError ? dispatch.reason.status : undefined,
      });
    }
    if (results.some((result) => result.status === 'rejected'))
      throw new Error('Scheduled backup delivery incomplete');
  },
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
        if (mismatch && message.attempts === 1) failures.push(versionId);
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
