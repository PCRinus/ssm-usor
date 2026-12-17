import { beforeEach, expect, it, vi } from 'vitest';

import {
  callsTo,
  databaseError,
  mockUpstream,
  stubFetch,
  testEnv,
  testOrganizationId,
  testSecretKey,
  type UpstreamCall,
  upstreamCalls,
} from '../../test/upstream';
import { removeDeferredFiles, scheduledDeferredFileRemovals } from './deferred-removals';

const dueRpc = '/rest/v1/rpc/due_deferred_file_removals';
const storage = '/storage/v1/object/';
const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey, ENVIRONMENT: 'production' });

const file = (bucket = 'client-files') => ({
  bucket,
  path: `${testOrganizationId}/${crypto.randomUUID()}/${crypto.randomUUID()}.pdf`,
});
const statementFolder = `${testOrganizationId}/${crypto.randomUUID()}/work-accidents/${crypto.randomUUID()}/statements/${crypto.randomUUID()}`;

const prefixes = (call: UpstreamCall) => (call.body as { prefixes: string[] }).prefixes;
const removedByStorage = (call: UpstreamCall) => prefixes(call).map((name) => ({ name }));
const deletions = () =>
  upstreamCalls()
    .filter(({ method }) => method === 'DELETE')
    .map((call) => [call.url.pathname.replace(storage, ''), prefixes(call)]);

function upstream(rows: unknown, remove: (call: UpstreamCall) => unknown = removedByStorage) {
  mockUpstream({ [dueRpc]: () => rows, [`DELETE ${storage}*`]: remove });
}

stubFetch();

let logged: ReturnType<typeof vi.spyOn>[];
beforeEach(() => {
  vi.restoreAllMocks();
  logged = (['log', 'warn', 'error'] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation(() => undefined)
  );
});
const log = () => JSON.stringify(logged.flatMap((spy) => spy.mock.calls));

it('removes each due file on its own with the secret key', async () => {
  const statement = {
    bucket: 'work-accident-statements',
    path: `${statementFolder}/signed-12345678.pdf`,
  };
  const due = [file('documents'), file(), statement];
  upstream(due);

  expect(await removeDeferredFiles(env)).toEqual({ due: 3, removed: 3, invalid: 0 });

  const [request] = callsTo(dueRpc, 'POST');
  expect(request!.body).toEqual({ p_limit: 100 });
  expect(deletions()).toEqual(due.map(({ bucket, path }) => [bucket, [path]]));
  expect(upstreamCalls().every(({ secret }) => secret)).toBe(true);
});

it.each([undefined, 'non-prod'])('asks for nothing when the environment is %s', async (name) => {
  await scheduledDeferredFileRemovals({ ...env, ENVIRONMENT: name });
  expect(upstreamCalls()).toEqual([]);
});

it('only asks the database when nothing is due', async () => {
  upstream([]);
  await scheduledDeferredFileRemovals(env);
  expect(upstreamCalls()).toHaveLength(1);
  expect(log()).toBe('[]');
});

it('refuses foreign buckets and unsafe paths, and asks once for a repeated file', async () => {
  const due = file();
  upstream([
    { ...due, bucket: 'billing-invoices' },
    { ...due, bucket: 'imports' },
    { ...due, path: `${testOrganizationId}/../${crypto.randomUUID()}.pdf` },
    { ...due, path: testOrganizationId },
    { ...due, path: `organization/${crypto.randomUUID()}.pdf` },
    { ...due, path: '' },
    { ...due, path: null },
    { bucket: 'work-accident-statements', path: `${statementFolder}/id-photo` },
    due,
    due,
    { ...due, bucket: 'documents' },
  ]);

  expect(await removeDeferredFiles(env)).toEqual({ due: 2, removed: 2, invalid: 8 });
  expect(deletions()).toEqual([
    ['client-files', [due.path]],
    ['documents', [due.path]],
  ]);
});

it('counts only what Storage names as removed and goes on past the rest', async () => {
  const due = Array.from({ length: 4 }, () => file());
  const answers: (() => unknown)[] = [
    () => [],
    () => Response.json({ message: `refused ${due[1]!.path}` }, { status: 500 }),
    () => Promise.reject(new Error(`lost ${due[2]!.path}`)),
  ];
  upstream(due, (call) => (answers.shift() ?? (() => removedByStorage(call)))());

  await scheduledDeferredFileRemovals(env);

  expect(deletions().map(([, paths]) => paths)).toEqual(due.map(({ path }) => [path]));
  expect(log()).toContain('1 of 4 confirmed removed');
  expect(log()).not.toContain(testOrganizationId);
});

it('sends one deletion at a time', async () => {
  let active = 0;
  let peak = 0;
  upstream(
    Array.from({ length: 100 }, () => file()),
    async (call) => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return removedByStorage(call);
    }
  );
  expect(await removeDeferredFiles(env)).toMatchObject({ due: 100, removed: 100 });
  expect(peak).toBe(1);
});

it('starts no deletion after the time limit', async () => {
  const limit = new AbortController();
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) =>
    ms === 240_000 ? limit.signal : timeout(ms)
  );
  upstream([file(), file()], (call) => {
    limit.abort();
    return removedByStorage(call);
  });
  expect(await removeDeferredFiles(env)).toEqual({ due: 2, removed: 1, invalid: 0 });
  expect(deletions()).toHaveLength(1);
});

it.each([
  ['an unexpected error code', () => databaseError(testOrganizationId, 'private detail')],
  ['a failed query', () => databaseError('42501', 'private detail')],
  ['more rows than it asked for', () => Array.from({ length: 101 }, () => file())],
])('removes nothing after %s and does not throw', async (_case, rows) => {
  mockUpstream({ [dueRpc]: rows });
  await scheduledDeferredFileRemovals(env);
  expect(deletions()).toEqual([]);
  expect(log()).toContain('Deferred file removal failed');
  expect(log()).not.toMatch(new RegExp(`private detail|${testOrganizationId}`));
});
