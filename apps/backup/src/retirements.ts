import { fileBackupRetirementSchema } from '@ssm-usor/contracts';
import { z } from 'zod';

import { r2 } from './r2';
import { writeRetirement } from './retention';
import { BackupIntegrityError } from './storage';
import { BackupRequestError, scopedSupabase, type SupabaseEnv } from './supabase';
import { utc } from './time';

interface RetirementBindings extends SupabaseEnv {
  FILES: R2Bucket;
  RETIREMENT_TOKEN: string;
}

const claim = z.strictObject({
  claim_token: z.uuid(),
  retirement: fileBackupRetirementSchema.extend({ retiredAt: utc }),
});

const batchSize = 10;
const batchLimit = 10;

export default {
  async scheduled(_event, env) {
    const store = r2(env.FILES);
    let failure: string | undefined;
    for (let batch = 0; batch < batchLimit; batch++) {
      let db;
      let rows;
      try {
        db = scopedSupabase(env, env.RETIREMENT_TOKEN, 'file_backup_retirement_writer');
        rows = z
          .array(z.unknown())
          .max(batchSize)
          .parse(await db.rpc('claim_file_backup_retirements', {}));
      } catch (error) {
        console.error({
          event: 'retirement_claim_failed',
          status: error instanceof BackupRequestError ? error.status : undefined,
        });
        failure = 'Retirement claim failed';
        break;
      }

      for (const row of rows) {
        const parsed = claim.safeParse(row);
        try {
          if (!parsed.success) throw new BackupIntegrityError('Invalid retirement claim');
          const { retirement, claim_token } = parsed.data;
          await writeRetirement(store, retirement);
          const completed = await db.rpc('complete_file_backup_retirement', {
            p_version_id: retirement.versionId,
            p_claim_token: claim_token,
          });
          if (completed !== true) throw new Error('Retirement lease lost');
        } catch (error) {
          failure = 'Retirement delivery incomplete';
          console.error({
            event:
              error instanceof BackupIntegrityError ? 'retirement_mismatch' : 'retirement_failed',
            versionId: parsed.data?.retirement.versionId,
          });
        }
      }
      if (rows.length < batchSize) break;
    }
    if (failure) throw new Error(failure);
  },
} satisfies ExportedHandler<RetirementBindings>;
