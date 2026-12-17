import { fileBackupRetirementSchema } from '@ssm-usor/contracts';
import { z } from 'zod';

import { r2 } from './r2';
import { writeRetirement } from './retention';
import { BackupIntegrityError } from './storage';
import {
  BackupRequestError,
  batchWindowMs,
  copyDatabase,
  type CopyEnv,
  leaseRequestMs,
} from './supabase';
import { utc } from './time';

export interface RetirementBindings extends CopyEnv {
  FILES: R2Bucket;
}

const claim = z.strictObject({
  claim_token: z.uuid(),
  retirement: fileBackupRetirementSchema.extend({ retiredAt: utc }),
});

async function claimRetirements(env: RetirementBindings) {
  const db = copyDatabase(env);
  const rows = z
    .array(z.unknown())
    .max(100)
    .parse(await db.rpc('claim_file_backup_retirements', {}, AbortSignal.timeout(leaseRequestMs)));
  return { db, rows };
}

export async function deliverRetirements(env: RetirementBindings) {
  const stopAt = Date.now() + batchWindowMs;
  const { db, rows } = await claimRetirements(env).catch((error: unknown) => {
    console.error({
      event: 'retirement_claim_failed',
      status: error instanceof BackupRequestError ? error.status : undefined,
    });
    throw new Error('Retirement claim failed');
  });

  const deadline = new Error('Backup batch deadline reached');
  const store = r2(env.FILES);
  let incomplete = false;
  for (const row of rows) {
    const parsed = claim.safeParse(row);
    try {
      if (Date.now() >= stopAt) throw deadline;
      if (!parsed.success) throw new BackupIntegrityError('Invalid retirement claim');
      const { retirement, claim_token } = parsed.data;
      await writeRetirement(store, retirement);
      if (Date.now() >= stopAt) throw deadline;
      const completed = await db.rpc(
        'complete_file_backup_retirement',
        {
          p_version_id: retirement.versionId,
          p_claim_token: claim_token,
        },
        AbortSignal.timeout(leaseRequestMs)
      );
      if (completed !== true) throw new Error('Retirement lease lost');
    } catch (error) {
      if (error === deadline) {
        console.error({ event: 'retirement_deadline' });
        throw error;
      }
      incomplete = true;
      console.error({
        event: error instanceof BackupIntegrityError ? 'retirement_mismatch' : 'retirement_failed',
        versionId: parsed.data?.retirement.versionId,
      });
    }
  }
  if (incomplete) throw new Error('Retirement delivery incomplete');
}
