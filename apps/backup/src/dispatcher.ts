import { fileBackupMessageSchema } from '@ssm-usor/contracts';
import { z } from 'zod';

import { supabase } from './supabase';

const due = z.array(z.object({ version_id: z.uuid() })).max(100);

export default {
  async scheduled(_event, env) {
    const db = supabase(env, env.DISPATCHER_TOKEN);
    const rows = due.parse(await db.rpc('dispatch_file_backups', { p_limit: 100 }));
    if (rows.length) {
      await env.FILE_BACKUPS.sendBatch(
        rows.map(({ version_id }) => ({
          body: fileBackupMessageSchema.parse({ versionId: version_id }),
          contentType: 'json' as const,
        }))
      );
    }
  },
} satisfies ExportedHandler<DispatcherBindings>;
