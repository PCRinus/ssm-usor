import { expect, it, vi } from 'vitest';

import { callsTo, mockUpstream, stubFetch, testEnv, testSecretKey } from '../../test/upstream';
import { deleteDueIdPhotos, idPhotoDeletionDeps } from './id-photo-deletion';

const at = new Date('2026-12-08T02:41:00Z');
const photo = (n: number) => ({
  statementId: `d4d4d4d4-0000-4000-8000-00000000000${n}`,
  path: `org/client/work-accidents/case/statements/${n}/id-photo`,
});

function deps(due: ReturnType<typeof photo>[]) {
  return {
    due: vi.fn(async () => due),
    removeObjects: vi.fn<(paths: string[]) => Promise<void>>(async () => undefined),
    markDeleted: vi.fn<(statementId: string, at: Date) => Promise<void>>(async () => undefined),
    now: () => at,
  };
}

it('removes the due photos before the rows forget them', async () => {
  const job = deps([photo(1), photo(2)]);
  const order: string[] = [];
  job.removeObjects.mockImplementation(async () => void order.push('remove'));
  job.markDeleted.mockImplementation(async () => void order.push('mark'));
  expect(await deleteDueIdPhotos(job)).toEqual({ due: 2, deleted: 2 });
  expect(job.removeObjects).toHaveBeenCalledWith([photo(1).path, photo(2).path]);
  expect(job.markDeleted).toHaveBeenCalledWith(photo(1).statementId, at);
  expect(order).toEqual(['remove', 'mark', 'mark']);
});

it('leaves the rows of photos it could not remove, so they are due again', async () => {
  const job = deps([photo(1)]);
  job.removeObjects.mockRejectedValue(new Error('storage down'));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(await deleteDueIdPhotos(job)).toEqual({ due: 1, deleted: 0 });
  expect(job.markDeleted).not.toHaveBeenCalled();
});

stubFetch();

it('asks the database which photos are due and clears the path with the deletion time', async () => {
  mockUpstream({
    '/rest/v1/rpc/work_accident_id_photos_due': () => [
      { statement_id: photo(1).statementId, id_photo_path: photo(1).path },
    ],
    '/rest/v1/work_accident_statements': () => [],
  });
  const store = idPhotoDeletionDeps(testEnv({ SUPABASE_SECRET_KEY: testSecretKey }));
  expect(await store.due()).toEqual([photo(1)]);
  await store.markDeleted(photo(1).statementId, at);
  const [update] = callsTo('/rest/v1/work_accident_statements', 'PATCH');
  expect(update!.secret).toBe(true);
  expect(update!.body).toEqual({ id_photo_path: null, id_photo_deleted_at: at.toISOString() });
  expect(update!.url.searchParams.get('id_photo_path')).toBe('not.is.null');
});
