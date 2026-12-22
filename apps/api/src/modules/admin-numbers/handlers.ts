import { adminNumbersQuerySchema, adminNumbersSchema } from '@ssm-usor/contracts';
import type { Context } from 'hono';

import { createAdminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { parsed } from '../../lib/validation';

export async function getNumbers(c: Context<ApiEnv>) {
  const query = parsed(adminNumbersQuerySchema, c.req.query());
  const { data, error } = await createAdminClient(c).rpc('admin_business_numbers', {
    p_include_tests: query.includeTests,
  });
  if (error) throw fromDatabaseError(error, 'read business numbers');
  return c.json(adminNumbersSchema.parse(data));
}
