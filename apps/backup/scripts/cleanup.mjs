import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import cleanup from '../src/cleanup.ts';
import { scopedSupabase } from '../src/supabase.ts';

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
      set statement_timeout = '2s';
      do $$ begin
        perform private.lock_removal_key('client-files', '${path}');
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

async function drill() {
  const { API_URL, JWT_SECRET, PUBLISHABLE_KEY } = JSON.parse(cli('status', '-o', 'json'));
  assert.equal(API_URL, 'http://127.0.0.1:59241');
  function token(role) {
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const data =
      encode({ alg: 'HS256', typ: 'JWT' }) +
      '.' +
      encode({ role, sub: randomUUID(), exp: Math.floor(Date.now() / 1000) + 600 });
    return data + '.' + createHmac('sha256', JWT_SECRET).update(data).digest('base64url');
  }
  const env = {
    SUPABASE_URL: API_URL,
    SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
    REMOVAL_TOKEN: token('file_removal_worker'),
  };
  const db = scopedSupabase(env, env.REMOVAL_TOKEN, 'file_removal_worker');
  const claim = () => db.rpc('claim_deferred_file_removals', {});
  const org = randomUUID();
  const id = randomUUID();
  const path = org + '/' + randomUUID() + '/' + id + '.pdf';
  const base = API_URL + '/storage/v1/object/';
  const key = 'client-files/' + path;
  const bytes = 'synthetic';
  const digest = createHash('sha256').update(bytes).digest('hex');
  const upload = (key) =>
    fetch(base + key, {
      method: 'POST',
      headers: {
        apikey: PUBLISHABLE_KEY,
        Authorization: 'Bearer ' + token('service_role'),
        'Content-Type': 'application/pdf',
      },
      body: bytes,
      redirect: 'error',
    });
  assert.equal((await upload(key)).status, 200);
  assert.equal((await upload('documents/' + path)).status, 200);
  sql('insert into private.file_backup_deployment values (true)');
  const register = `private.register_file_backup('${org}','client-file','${id}',1,'${path}','${digest}',${bytes.length},'application/pdf')`;
  await pinDuringMutation(path, register);
  sql(`
    select ${register};
    insert into private.deferred_file_removals (organization_id,bucket,path) values ('${org}','client-files','${path}');
    insert into private.file_backup_retirements (version_id,reason,retired_at)
      select version_id,'deleted',now() from private.file_backup_versions;
  `);
  assert.equal((await claim()).length, 0);
  sql(`
    insert into private.reconciled_file_objects (version_id, object_id)
      select version_id, storage_id from private.file_backup_versions;
  `);
  const neighbor = org + '/' + randomUUID() + '/' + randomUUID() + '.pdf';
  assert.equal((await upload('client-files/' + neighbor)).status, 200);
  const mixed = await fetch(base + 'client-files', {
    method: 'DELETE',
    headers: {
      apikey: PUBLISHABLE_KEY,
      Authorization: 'Bearer ' + token('service_role'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prefixes: [path, neighbor] }),
    redirect: 'error',
  });
  assert.equal(mixed.status, 200);
  assert.deepEqual(
    (await mixed.json()).map((row) => row.name),
    [neighbor]
  );
  assert.equal(sql("select name from storage.objects where bucket_id = 'client-files'"), path);
  sql('update private.file_backup_versions set verified_at = now()');
  assert.equal((await claim()).length, 0);
  sql('update private.file_backup_retirements set marker_verified_at = now()');
  const [first, second] = await Promise.all([claim(), claim()]);
  assert.equal(first.length + second.length, 1);
  const [lease] = first.concat(second);
  const request = (method, target, row = lease, body) =>
    fetch(base + target, {
      method,
      redirect: 'error',
      headers: {
        apikey: PUBLISHABLE_KEY,
        Authorization: 'Bearer ' + env.REMOVAL_TOKEN,
        ...(body && { 'Content-Type': 'application/json' }),
        'x-removal-object': row.object_id,
        'x-removal-claim': row.claim_token,
      },
      body: body && JSON.stringify(body),
    });
  const exact = key + '?versionId=' + lease.object_version;
  assert.equal((await request('GET', 'authenticated/' + key)).ok, false);
  assert.equal((await request('POST', 'sign/' + key, lease, { expiresIn: 60 })).ok, false);
  const list = await request('POST', 'list/client-files', lease, { prefix: org });
  if (list.ok) assert.equal((await list.json()).length, 0);
  assert.equal((await request('DELETE', 'documents/' + path)).ok, false);
  assert.equal((await request('DELETE', exact, { ...lease, claim_token: randomUUID() })).ok, false);
  assert.equal((await request('DELETE', exact, { ...lease, object_id: randomUUID() })).ok, false);
  const batch = await request('DELETE', 'client-files', lease, { prefixes: [path] });
  if (batch.ok) assert.equal((await batch.json()).length, 0);
  sql('delete from private.file_backup_deployment');
  assert.equal((await request('DELETE', exact)).ok, false);
  const expire = () =>
    sql("update private.deferred_file_removals set due_at = now() - interval '1 minute'");
  sql('insert into private.file_backup_deployment values (true)');
  expire();
  assert.equal((await request('DELETE', exact)).ok, false);
  const [retry] = await claim();
  assert.equal((await request('DELETE', exact)).ok, false);

  sql(`
    create sequence private.removal_attempt;
    create function private.interrupt_removal() returns trigger language plpgsql security definer set search_path = '' as $$
    begin
      if current_setting('role') = 'service_role' then
        perform nextval('private.removal_attempt');
        update private.file_backup_retirements set marker_verified_at = null;
      end if;
      return old;
    end;
    $$;
    create trigger interrupt_removal before delete on storage.objects
      for each row execute function private.interrupt_removal();
  `);
  assert.equal((await request('DELETE', exact, retry)).ok, false);
  assert.equal(sql('select is_called from private.removal_attempt'), 't');
  assert.equal(sql('select count(*) from storage.objects'), '2');
  assert.equal(
    sql('select count(*) from private.deferred_file_removals where removed_at is not null'),
    '0'
  );
  sql('drop trigger interrupt_removal on storage.objects');
  expire();

  const send = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      const response = await send(url, init);
      if (init.method === 'DELETE' && response.ok) throw new Error('Lost response');
      return response;
    };
    await assert.rejects(cleanup.scheduled({}, env), /Deferred file removal incomplete/);
  } finally {
    globalThis.fetch = send;
  }
  await cleanup.scheduled({}, env);
  assert.equal(sql('select bucket_id from storage.objects'), 'documents');
  assert.equal(
    sql(
      'select count(*) from private.deferred_file_removals where removed_at is not null and claim_token is null'
    ),
    '1'
  );
  assert.equal((await upload(key)).ok, false);
  console.log('Only the leased primary disappeared. The committed receipt survived response loss.');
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
