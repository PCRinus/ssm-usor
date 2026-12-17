import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  removeDeferredFiles,
  scheduledDeferredFileRemovals,
} from '../../api/src/modules/files/deferred-removals.ts';

const dir = mkdtempSync(join(tmpdir(), 'cleanup-drill-'));
const project = 'cleanup-' + randomUUID().slice(0, 18);
const cli = (...args) =>
  execFileSync('supabase', [...args, '--workdir', dir], { encoding: 'utf8' });
const psql = [
  'exec',
  '-i',
  'supabase_db_' + project,
  'psql',
  '-U',
  'postgres',
  '-XqAt',
  '-v',
  'ON_ERROR_STOP=1',
];
const sql = (input) => execFileSync('docker', psql, { input, encoding: 'utf8' }).trim();

async function pinDuringMutation(path, register) {
  const mutation = spawn('docker', psql);
  const closed = once(mutation, 'close');
  try {
    mutation.stdin.write(
      `begin; select 1 from storage.objects where bucket_id='client-files' and name='${path}' for update;\n`
    );
    const [locked] = await once(mutation.stdout, 'data', { signal: AbortSignal.timeout(10000) });
    assert.equal(locked.toString().trim(), '1');
    sql(`
      set lock_timeout = '200ms';
      do $$ begin
        perform ${register};
        raise exception 'registration ignored the object lock';
      exception when lock_not_available then null;
      end $$;
    `);
  } finally {
    mutation.stdin.end('rollback;\n');
    assert.equal((await closed)[0], 0);
  }
}

async function between(onResponse, run) {
  const send = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const response = await send(url, init);
    if (response.ok) onResponse(new URL(url).pathname, init.method);
    return response;
  };
  try {
    return await run();
  } finally {
    globalThis.fetch = send;
  }
}

async function drill() {
  const { API_URL, SECRET_KEY, PUBLISHABLE_KEY } = JSON.parse(cli('status', '-o', 'json'));
  assert.equal(API_URL, 'http://127.0.0.1:59241');
  const env = {
    ENVIRONMENT: 'production',
    SUPABASE_URL: API_URL,
    SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY: SECRET_KEY,
  };
  const org = randomUUID();
  const bytes = 'synthetic';
  const digest = createHash('sha256').update(bytes).digest('hex');
  const storage = (method, target, body, type = 'application/json') =>
    fetch(API_URL + '/storage/v1/object/' + target, {
      method,
      headers: {
        apikey: SECRET_KEY,
        Authorization: 'Bearer ' + SECRET_KEY,
        'Content-Type': type,
      },
      body,
      redirect: 'error',
    });
  const upload = (key) => storage('POST', key, bytes, 'application/pdf');
  const synthetic = () => {
    const id = randomUUID();
    const path = org + '/' + randomUUID() + '/' + id + '.pdf';
    const register = `private.register_file_backup('${org}','client-file','${id}',1,'${path}','${digest}',${bytes.length},'application/pdf')`;
    return { path, register };
  };
  const defer = ({ path, register }) =>
    sql(`
      select ${register};
      insert into private.deferred_file_removals (organization_id,bucket,path) values ('${org}','client-files','${path}');
      insert into private.file_backup_retirements (version_id,reason,retired_at)
        select version_id,'deleted',now() from private.file_backup_versions where path = '${path}';
    `);
  const verify = ({ path }) =>
    sql(`
      update private.file_backup_versions set verified_at = now() where path = '${path}';
      update private.file_backup_retirements set marker_verified_at = now()
        where version_id in (select version_id from private.file_backup_versions where path = '${path}');
    `);
  const state = ({ path }) =>
    sql(`select
      (select count(*) from storage.objects where bucket_id = 'client-files' and name = '${path}') || ' stored, ' ||
      (select count(*) from private.deferred_file_removals where path = '${path}' and removed_at is not null) || ' removed'`);
  const kept = '1 stored, 0 removed';
  const gone = '0 stored, 1 removed';

  const file = synthetic();
  assert.equal((await upload('client-files/' + file.path)).status, 200);
  assert.equal((await upload('documents/' + file.path)).status, 200);
  sql('insert into private.file_backup_deployment values (true)');
  await pinDuringMutation(file.path, file.register);
  defer(file);
  assert.deepEqual(await removeDeferredFiles(env), { due: 0, removed: 0, invalid: 0 });

  const neighbor = synthetic().path;
  assert.equal((await upload('client-files/' + neighbor)).status, 200);
  const mixed = await storage(
    'DELETE',
    'client-files',
    JSON.stringify({ prefixes: [file.path, neighbor] })
  );
  assert.equal(mixed.status, 200);
  assert.deepEqual(
    (await mixed.json()).map((row) => row.name),
    [neighbor]
  );
  assert.equal(state(file), kept);

  verify(file);
  await scheduledDeferredFileRemovals({ ...env, ENVIRONMENT: 'non-prod' });
  assert.equal(state(file), kept);
  sql('delete from private.file_backup_deployment');
  assert.equal((await removeDeferredFiles(env)).due, 0);
  sql('insert into private.file_backup_deployment values (true)');

  const ofFile = `where version_id in (select version_id from private.file_backup_versions where path = '${file.path}')`;
  const pin = sql(
    `select storage_id from private.file_backup_versions where path = '${file.path}'`
  );
  for (const [change, restore] of [
    [
      'delete from private.file_backup_deployment',
      'insert into private.file_backup_deployment values (true)',
    ],
    [
      `update private.file_backup_retirements set marker_verified_at = null ${ofFile}`,
      `update private.file_backup_retirements set marker_verified_at = now() ${ofFile}`,
    ],
    [
      `update private.file_backup_versions set verified_at = null ${ofFile}`,
      `update private.file_backup_versions set verified_at = now() ${ofFile}`,
    ],
    [
      `update private.file_backup_versions set storage_id = gen_random_uuid() ${ofFile}`,
      `update private.file_backup_versions set storage_id = '${pin}' ${ofFile}`,
    ],
  ]) {
    const result = await between(
      (path) => path.endsWith('/rpc/due_deferred_file_removals') && sql(change),
      () => removeDeferredFiles(env)
    );
    assert.deepEqual(result, { due: 1, removed: 0, invalid: 0 }, change);
    assert.equal(state(file), kept, change);
    sql(restore);
  }

  sql(`
    create function private.interrupt_removal() returns trigger language plpgsql as $$
    begin
      raise exception 'interrupted';
    end;
    $$;
    create trigger interrupt_removal after delete on storage.objects
      for each row execute function private.interrupt_removal();
  `);
  assert.deepEqual(await removeDeferredFiles(env), { due: 1, removed: 0, invalid: 0 });
  assert.equal(state(file), kept);
  sql('drop trigger interrupt_removal on storage.objects');

  const parallel = await Promise.all([removeDeferredFiles(env), removeDeferredFiles(env)]);
  assert.equal(parallel[0].removed + parallel[1].removed, 1);
  assert.equal(state(file), gone);
  assert.equal((await upload('client-files/' + file.path)).ok, false);

  const lost = synthetic();
  assert.equal((await upload('client-files/' + lost.path)).status, 200);
  defer(lost);
  verify(lost);
  const unanswered = await between(
    (path, method) => {
      if (method === 'DELETE') throw new Error('Lost response');
    },
    () => removeDeferredFiles(env)
  );
  assert.deepEqual(unanswered, { due: 1, removed: 0, invalid: 0 });
  assert.equal(state(lost), gone);
  assert.equal((await removeDeferredFiles(env)).due, 0);

  const last = synthetic();
  assert.equal((await upload('client-files/' + last.path)).status, 200);
  defer(last);
  verify(last);
  await scheduledDeferredFileRemovals(env);
  assert.equal(state(last), gone);
  assert.equal(
    sql("select string_agg(bucket_id || '/' || name, ',') from storage.objects"),
    'documents/' + file.path
  );
  console.log('Only verified deferred files disappeared. The removal survived a lost response.');
}

try {
  console.log('Isolated Supabase project:', project);
  cpSync('../../supabase/migrations', join(dir, 'supabase/migrations'), { recursive: true });
  writeFileSync(
    join(dir, 'supabase/config.toml'),
    `project_id = "${project}"
[api]
port = 59241
[db]
port = 59242
shadow_port = 59240
major_version = 17
[db.seed]
enabled = false
[studio]
enabled = false`
  );
  cli(
    'start',
    '-x',
    'studio,imgproxy,mailpit,postgres-meta,edge-runtime,logflare,vector,supavisor,realtime'
  );
  await drill();
} finally {
  try {
    cli('stop', '--no-backup', '--project-id', project);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
