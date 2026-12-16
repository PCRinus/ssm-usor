import { afterEach, expect, it, vi } from 'vitest';

import { adminClient } from '../../lib/admin-db';
import { callsTo, databaseError, routeUpstream, stubFetch } from '../../test/upstream';
import { env } from '../signing/upstream.fixture';
import { type NewSheet, supabaseSheetStore } from './store';

const rpc = '/rest/v1/rpc/publish_signed_sheet';
const backup = '989daab4-45f2-4c33-8c09-53f906536522';
const sheet: NewSheet = {
  organizationId: '11111111-0000-4000-8000-000000000001',
  clientId: '22222222-0000-4000-8000-000000000002',
  employeeId: '33333333-0000-4000-8000-000000000003',
  domain: 'ssm',
  sequence: 1,
  rowCapacity: 17,
  rowsUsed: 0,
  form: 2,
  storagePath: 'v1-00112233.pdf',
  digest: 'a'.repeat(64),
  sizeBytes: 120,
};

stubFetch();
afterEach(() => vi.restoreAllMocks());

it('retries the same sheet ID and only enqueues a matching publication', async () => {
  const enqueue = vi.fn();
  const discard = vi.fn();
  const store = supabaseSheetStore(adminClient(env), enqueue);
  let attempts = 0;
  routeUpstream({
    [rpc]: ({ body }) => {
      const { p_sheet_id, p_version, p_digest, p_path } = body as {
        p_sheet_id: string;
        p_version: number;
        p_digest: string;
        p_path: string;
      };
      return {
        committed: true,
        backup_version_id: backup,
        sheet:
          ++attempts === 1
            ? null
            : {
                id: p_sheet_id,
                version: p_version,
                digest: p_digest,
                storage_path: p_path,
                rows_used: 0,
              },
      };
    },
  });
  const created = await store.createSheet(sheet, discard);
  expect(created?.storagePath).toBe(sheet.storagePath);
  const writes = callsTo(rpc);
  expect(writes).toHaveLength(2);
  expect(writes[1]!.body).toEqual(writes[0]!.body);
  expect(enqueue.mock.calls).toEqual([[backup]]);
  routeUpstream({
    [rpc]: () => ({ committed: true, backup_version_id: backup, sheet: { id: sheet.employeeId } }),
  });
  await expect(
    store.advance(
      created!,
      { storagePath: 'v2-44556677.pdf', digest: 'b'.repeat(64), sizeBytes: 125 },
      discard
    )
  ).rejects.toMatchObject({ code: 'service_unavailable' });
  expect(enqueue).toHaveBeenCalledOnce();
  expect(discard).not.toHaveBeenCalled();
});

it('discards the candidate only after a confirmed first-attempt refusal', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const discard = vi.fn().mockResolvedValue(undefined);
  const store = supabaseSheetStore(adminClient(env));
  routeUpstream({ [rpc]: () => databaseError('23514', 'invalid_signed_file_path') });
  await expect(store.createSheet(sheet, discard)).rejects.toMatchObject({
    code: 'validation_error',
  });
  expect(discard).toHaveBeenCalledOnce();
});
