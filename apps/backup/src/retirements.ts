import { fileBackupRetirementSchema } from '@ssm-usor/contracts';
import { z } from 'zod';

import { r2 } from './r2';
import { writeRetirement } from './retention';
import { BackupIntegrityError } from './storage';
import { scopedSupabase, type SupabaseEnv, utc } from './supabase';

interface RetirementBindings extends SupabaseEnv {
  FILES: R2Bucket;
  RETIREMENT_TOKEN: string;
}

const claim = z.strictObject({
  claim_token: z.uuid(),
  retirement: fileBackupRetirementSchema.extend({ retiredAt: utc }),
});

export default {
  async scheduled(_event, env) {
    let db;
    let rows;
    try {
      db = scopedSupabase(env, env.RETIREMENT_TOKEN, 'file_backup_retirement_writer');
      rows = z
        .array(z.unknown())
        .max(10)
        .parse(await db.rpc('claim_file_backup_retirements', {}));
    } catch {
      throw new Error('Retirement claim failed');
    }

    const store = r2(env.FILES);
    const results = await Promise.all(
      rows.map(async (row) => {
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
          return true;
        } catch (error) {
          console.error({
            event:
              error instanceof BackupIntegrityError ? 'retirement_mismatch' : 'retirement_failed',
            versionId: parsed.data?.retirement.versionId,
          });
          return false;
        }
      })
    );
    if (results.includes(false)) throw new Error('Retirement delivery incomplete');
  },
} satisfies ExportedHandler<RetirementBindings>;
