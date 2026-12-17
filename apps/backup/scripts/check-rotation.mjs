import process from 'node:process';
import { json } from 'node:stream/consumers';

import { tokenExpiry } from '../src/supabase.ts';

try {
  const tokens = await json(process.stdin);
  const first = tokenExpiry(tokens.MONITOR_TOKEN, 'file_backup_monitor');
  const copy = tokenExpiry(tokens.COPIER_TOKEN, 'file_backup_copier');
  const scan = tokenExpiry(tokens.RECONCILER_TOKEN, 'file_backup_reconciler');
  if (first > Math.min(copy, scan) || first <= Date.now() + 30 * 86_400_000) throw new Error();
  console.log(`Rotate all three backup tokens before ${new Date(first).toISOString()}`);
} catch {
  console.error(
    'Check backup roles and expiry. The monitor must expire first or at the same time and have over 30 days left.'
  );
  process.exitCode = 1;
}
