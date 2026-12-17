import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';

import { convertV4MiniflareOptions, Miniflare } from 'miniflare';

import { createApp } from '../../api/src/app.ts';
import { adminClient } from '../../api/src/lib/admin-db.ts';
import { createDataClient } from '../../api/src/lib/db.ts';
import { adminFileStore } from '../../api/src/lib/files.ts';
import { publishDraft } from '../../api/src/modules/documents/publication.ts';
import { recordSignedCopy, removeSignedCopy } from '../../api/src/modules/documents/revisions.ts';
import { issuedOf, readDocument } from '../../api/src/modules/documents/rows.ts';
import { publishPlan, removePlan } from '../../api/src/modules/evacuation-plans/publication.ts';
import { readPlan } from '../../api/src/modules/evacuation-plans/rows.ts';
import { removeDeferredFiles } from '../../api/src/modules/files/deferred-removals.ts';
import { supabaseSheetStore } from '../../api/src/modules/signed-sheets/store.ts';
import { currentSheetPdf } from '../../api/src/modules/signed-sheets/stored.ts';
import { runVerification } from '../src/checks.ts';
import { r2 } from '../src/r2.ts';
import { listFileBackups, recoverFileBackup } from '../src/recovery.ts';
import { objectKey } from '../src/storage.ts';
import { supabase } from '../src/supabase.ts';
import { publishSyntheticCopy, verifySyntheticCopy } from '../src/synthetic-copy.ts';
import { interruptReconciliation } from './reconciliation.mjs';

const dir = mkdtempSync(join(tmpdir(), 'backup-drill-'));
const project = 'backup-' + randomUUID().slice(0, 18);
const run = (command, args, options = {}) =>
  execFileSync(command, args, { encoding: 'utf8', ...options }).trim();
const cli = (...args) => run('supabase', [...args, '--workdir', dir]);
const sql = (input) =>
  run(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_' + project,
      'psql',
      '-U',
      'postgres',
      '-XqAt',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input }
  );
const digest = (data) => createHash('sha256').update(data).digest('hex');
const signer = (mode, input) =>
  run('.venv/bin/python', [resolve('scripts/sheet.py'), dir, mode], {
    cwd: '../pdf/signer',
    env: { ...process.env, PYTHONPATH: '.' },
    input,
  });
const organizationId = '11111111-0000-4000-8000-000000000001';
const clientId = 'c1c1c1c1-0000-4000-8000-000000000001';
const employeeId = 'e1e1e1e1-0000-4000-8000-000000000001';
const path = `${organizationId}/signed-sheets/${clientId}/${employeeId}/ssm-1/v3-abcde123.pdf`;
const owner = 'aaaaaaaa-0000-4000-8000-000000000001';
const outsider = 'bbbbbbbb-0000-4000-8000-000000000001';

async function exerciseSyntheticCopy(adminEnv, reconciler, bucket, dispatch) {
  const credentials = { email: 'probe@example.test', password: randomUUID() };
  const { auth } = adminClient(adminEnv);
  const created = await auth.admin.createUser({ ...credentials, email_confirm: true });
  assert.ifError(created.error);
  const userId = created.data.user.id;
  sql(`insert into public.organization_members (user_id, organization_id, role)
    values ('${userId}', '${organizationId}', 'specialist')`);
  const login = await auth.signInWithPassword(credentials);
  assert.ifError(login.error);
  const probe = { synthetic: true, organizationId, clientId, userId };
  let uploaded;
  let status;
  const scope = JSON.parse(
    sql(`select json_build_object('synthetic', true, 'userId', m.user_id,
    'organizationId', m.organization_id, 'clientId', c.id)
    from public.organization_members m join public.clients c using (organization_id)
    where m.user_id = '${login.data.user.id}'`)
  );
  const publication = await publishSyntheticCopy(probe, {
    scope,
    async upload(path, init) {
      assert.equal(path.split('?')[0], `/clients/${clientId}/files`);
      uploaded = Buffer.from(init.body);
      const headers = {
        ...init.headers,
        Authorization: 'Bearer ' + login.data.session.access_token,
      };
      const response = await createApp().request(path, { ...init, headers }, adminEnv);
      status = response.status;
      return response;
    },
  });
  assert.equal(status, 201);
  assert.equal(publication.status, 'published');
  const saved = JSON.stringify(publication);
  const check = () =>
    verifySyntheticCopy(probe, JSON.parse(saved), reconciler, { get: r2(bucket).get });
  const probeId = sql(`select v.version_id from private.file_backup_versions v
    join public.client_files f on f.id::text = v.source_id
    where v.file_role = 'client-file' and v.verified_at is null and f.ready_at is not null
      and f.uploaded_by = '${userId}'`);
  assert.ok(probeId);
  assert.equal((await check()).status, 'failed');
  await dispatch();
  assert.equal((await check()).status, 'verified');
  const key = objectKey({ organizationId, versionId: probeId });
  const stored = Buffer.from(await (await bucket.get(key)).arrayBuffer());
  assert.deepEqual(stored, uploaded);
  stored[0] ^= 1;
  await bucket.put(key, stored);
  assert.equal((await check()).status, 'failed');
  await bucket.put(key, uploaded);
  const result = await check();
  assert.equal(result.status, 'verified');
  console.log(
    'Verified a synthetic client upload through the dispatcher and rejected same-size corruption'
  );
  return result;
}

async function drill() {
  const [trainee, trainer] = JSON.parse(signer('sign'));
  const first = readFileSync(join(dir, 'first.pdf'));
  const before = readFileSync(join(dir, 'before.pdf'));
  const signed = readFileSync(join(dir, 'signed.pdf'));
  const { API_URL, JWT_SECRET, SECRET_KEY, PUBLISHABLE_KEY } = JSON.parse(
    cli('status', '-o', 'json')
  );
  assert.equal(API_URL, 'http://127.0.0.1:57431');
  const env = { SUPABASE_URL: API_URL, SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY };
  function jwt(role, sub = randomUUID()) {
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const data =
      encode({ alg: 'HS256', typ: 'JWT' }) +
      '.' +
      encode({ role, sub, exp: Math.floor(Date.now() / 1000) + 600 });
    return data + '.' + createHmac('sha256', JWT_SECRET).update(data).digest('base64url');
  }
  const copier = jwt('file_backup_copier');
  const adminEnv = { ...env, SUPABASE_SECRET_KEY: SECRET_KEY };
  const files = adminFileStore(adminEnv);
  const original = path.replace('v3-abcde123', 'v1-00000000');
  await files.writeDocument(original, before, { replace: false });
  sql(`\\set original_path ${original}
    \\set original_digest ${digest(before)}
    ${readFileSync('scripts/sheet.sql', 'utf8')}`);
  sql(`
    insert into auth.users (id,email) values ('${outsider}','other@test');
    insert into public.organizations (id,name) values ('22222222-0000-4000-8000-000000000002','Org B');
    insert into public.organization_members (user_id,organization_id,role) values ('${outsider}','22222222-0000-4000-8000-000000000002','owner');
  `);
  async function publish(revision, name, serial, input, bytes) {
    const candidate = path.replace('v3-', 'v' + revision + '-');
    await files.writeDocument(candidate, bytes, { replace: false });
    return JSON.parse(
      sql(`begin;
      set local role service_role;
      select row_to_json(f) from public.signature_requests q
      join public.signing_session_items i on i.request_id=q.id
      join public.signing_sessions s on s.id=i.session_id
      join public.signed_sheet_rows r on r.training_record_id=q.training_record_id
      cross join lateral public.finalize_signature(q.id,r.signed_sheet_id,${revision - 1},'${candidate}',
        jsonb_build_object('slot',q.slot,'signer_account_id',q.signer_account_id,'signer_name','${name}',
          'channel',s.channel,'address',s.address,'signed_at','2026-10-18T09:30:00+03:00',
          'digest_before','${digest(input)}','digest_after','${digest(bytes)}',
          'certificate_serial','${serial}','signing_session_id',s.id),${bytes.length},r.id) f
      where q.id='9a9a9a9a-0000-4000-8000-00000000000${revision - 1}';
      commit;`)
    );
  }
  assert.deepEqual(await publish(2, 'Ion Popescu', trainee, before, first), {
    committed: true,
    backup_version_id: null,
  });
  assert.equal(sql('select count(*) from private.file_backup_versions'), '0');
  console.log('Disabled signing produced no ID or ledger row');
  await files.writeDocument(path.replace('v3-abcde123', 'v2-deadbeef'), signed, { replace: false });
  let interrupted = false;
  const queue = 'ssm-usor-backup';
  const messages = [];
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: 'monitor',
          modules: true,
          scriptPath: '.wrangler/monitor/monitor.js',
          compatibilityDate: '2026-12-17',
          durableObjects: { MONITOR: { className: 'BackupMonitor', useSQLite: true } },
          bindings: {
            ...env,
            SUPABASE_URL: 'https://db.example.test',
            MONITOR_TOKEN: jwt('file_backup_monitor'),
            DISCORD_BACKUP_WEBHOOK: 'https://discord.example.test/report',
            HEARTBEAT_URL: 'https://heartbeat.example.test/success',
          },
          async outboundService(request) {
            if (request.url === 'https://db.example.test/rest/v1/rpc/file_backup_health')
              return fetch(API_URL + '/rest/v1/rpc/file_backup_health', {
                method: 'POST',
                headers: Object.fromEntries(request.headers),
                body: '{}',
                redirect: 'manual',
              });
            if (request.url === 'https://discord.example.test/report')
              messages.push((await request.json()).content);
            else assert.equal(request.url, 'https://heartbeat.example.test/success');
            return new Response(null, { status: 204 });
          },
        },
        {
          name: 'copier',
          compatibilityDate: '2026-12-08',
          modules: true,
          scriptPath: '.wrangler/copier/consumer.js',
          r2Buckets: ['FILES', 'ARCHIVES'],
          bindings: { ...env, COPIER_TOKEN: copier },
          queueProducers: { FILE_BACKUPS: queue },
          queueConsumers: { [queue]: { maxBatchSize: 1 } },
          async outboundService(request) {
            if (request.url.endsWith('/complete_file_backup') && !interrupted) {
              interrupted = true;
              return new Response(null, { status: 503 });
            }
            assert.equal(new URL(request.url).origin, API_URL);
            return fetch(request.url, {
              redirect: 'manual',
              headers: Object.fromEntries(request.headers),
              method: request.method,
              body: request.body,
              duplex: 'half',
            });
          },
        },
      ],
    })
  );
  try {
    const bucket = await mf.getR2Bucket('FILES', 'copier');
    const reconciler = { ...env, RECONCILER_TOKEN: jwt('file_backup_reconciler') };
    const { versionId, verifyCoverage } = await interruptReconciliation({
      env: reconciler,
      sql,
      bucket,
      publish: () => publish(3, 'Ana Specialist', trainer, first, signed),
    });
    const reader = supabase(env, copier);
    await assert.rejects(reader.download('documents', path));
    await assert.rejects(reader.rpc('due_deferred_file_removals', { p_limit: 1 }));
    const consumer = await mf.getWorker('copier');
    const dlq = await consumer.queue(queue + '-dead-letter', [
      { id: randomUUID(), timestamp: new Date(), attempts: 1, body: { versionId } },
    ]);
    assert.equal(dlq.explicitAcks.length, 1);
    assert.equal(
      sql('select bool_and(claim_until is null) from private.file_backup_versions'),
      't'
    );
    const deliver = (id = versionId) =>
      consumer.queue(queue, [
        { id: randomUUID(), timestamp: new Date(), attempts: 1, body: { versionId: id } },
      ]);
    assert.equal((await deliver()).retryMessages.length, 1);
    assert.ok(interrupted);
    assert.equal(
      digest(await new Response(await reader.download('documents', path)).bytes()),
      digest(signed)
    );
    await assert.rejects(reader.download('documents', path.replace('v3-', 'v2-')));
    await files.removeDocument(path);
    assert.equal(digest(await files.readDocument(path)), digest(signed));
    // Simulate provider loss outside the guarded API, only on the disposable project.
    sql(`begin;
      set local session_replication_role = replica;
      delete from storage.objects where bucket_id = 'documents' and name = '${path}';
      commit;`);
    await assert.rejects(files.readDocument(path));
    sql(
      "update private.file_backup_versions set claim_until=now()-interval '1 minute' where claim_until is not null"
    );
    async function dispatch() {
      assert.equal((await consumer.scheduled()).outcome, 'ok');
      const verified = () =>
        sql('select bool_and(verified_at is not null) from private.file_backup_versions');
      for (let i = 0; i < 30 && verified() !== 't'; i++) await setTimeout(200);
      assert.equal(verified(), 't');
    }
    await dispatch();
    assert.equal((await deliver()).explicitAcks.length, 1);
    console.log('Interrupted completion recovered through the scheduled dispatcher and queue');
    const store = {
      get: r2(bucket).get,
      async *list(prefix) {
        const page = await bucket.list({ prefix });
        assert.equal(page.truncated, false);
        for (const obj of page.objects) yield obj.key;
      },
    };
    const sheets = await Array.fromAsync(listFileBackups(store, organizationId));
    const { manifest } = sheets.find((item) => item.manifest?.versionId === versionId);
    const evidence = JSON.parse(
      sql('select json_agg(e order by slot) from public.training_signatures e')
    );
    assert.equal(evidence.length, 2);
    assert.equal(evidence[0].digest_before, digest(before));
    assert.equal(evidence[0].digest_after, digest(first));
    assert.equal(evidence[1].digest_before, digest(first));
    assert.equal(manifest.sha256, evidence[1].digest_after);
    assert.equal(manifest.path, path);
    const beside = path.replace('ssm-1/v3', 'ssm-2/v1');
    await files.writeDocument(beside, before, { replace: false });
    const chunks = [];
    await recoverFileBackup(
      store,
      manifest,
      new WritableStream({
        write(chunk) {
          chunks.push(chunk);
        },
        async close() {
          await files.writeDocument(manifest.path, Buffer.concat(chunks), { replace: false });
        },
      })
    );
    assert.equal(digest(await files.readDocument(beside)), digest(before));
    await assert.rejects(reader.download('documents', path));
    const read = (sub) =>
      currentSheetPdf(
        {
          store: supabaseSheetStore(
            createDataClient({
              env,
              get: () => jwt('authenticated', sub),
              req: { raw: new Request(API_URL) },
            })
          ),
          files,
          pdf: null,
          signer: null,
        },
        employeeId,
        'ssm',
        { clientId, sequence: 1 }
      );
    assert.equal(await read(outsider), null);
    const { pdf } = await read(owner);
    assert.equal(digest(pdf), evidence[1].digest_after);
    const signatures = JSON.parse(signer('verify', pdf));
    assert.equal(signatures.length, 2);
    for (const [index, sig] of signatures.entries()) {
      const row = evidence[index];
      assert.ok(sig.intact && sig.trusted && sig.modificationsPermitted);
      assert.equal(sig.certified, index === 0);
      assert.equal(sig.certificateSerial, row.certificate_serial);
      assert.equal(sig.subjectSerialNumber, row.signer_account_id);
      assert.equal(sig.signerName, row.signer_name);
      assert.equal(sig.field, 'row1_' + row.slot);
      assert.equal(Date.parse(sig.signedAt), Date.parse(row.signed_at));
    }
    assert.equal(signatures[1].coverage, 'entire');
    console.log(
      'Recovered PDF and evidence verified, adjacent file preserved, second organization denied'
    );

    const reports = await verifyCoverage(manifest);
    const namespace = await mf.getDurableObjectNamespace('MONITOR', 'monitor');
    const monitor = namespace.get(namespace.idFromName('backups'));
    const archives = await mf.getR2Bucket('ARCHIVES', 'copier');
    const pinned = {
      synthetic: true,
      organizationId: randomUUID(),
      clientId: randomUUID(),
      userId: randomUUID(),
    };
    const { get, head } = r2(bucket);
    const verification = await runVerification(
      {
        env: reconciler,
        reader: { get, head },
        archives: { list: (options) => archives.list(options), head: (key) => archives.head(key) },
        monitor,
        synthetic: {
          target: pinned,
          account: { scope: pinned, upload: assert.fail, release: assert.fail },
        },
      },
      {
        mode: 'nightly',
        snapshotId: randomUUID(),
        previousVerifiedCutoff: reports.reconciliation.verifiedCutoff,
        fullVerifiedAt: reports.reconciliation.verifiedCutoff,
      }
    );
    assert.equal(verification.scanMode, 'nightly');
    assert.equal(verification.status, 'failed');
    assert.equal(verification.results.exports.status, 'missing');
    assert.equal(verification.copySource, 'publication');
    assert.equal(verification.results.restoreSample.checked, 3);
    assert.equal(verification.results.restoreSample.status, 'verified');
    assert.deepEqual(verification.unsubmitted, {});
    const delivery = await exerciseSyntheticCopy(adminEnv, reconciler, bucket, dispatch);
    await monitor.record({ delivery });
    await monitor.poll();
    assert.deepEqual(messages[0].split('\n').slice(1, 3), ['missing_baseline', 'exports_missing']);
    assert.match(messages[0], /Verified versions: 3/);
    assert.doesNotMatch(messages[0], /unverified|unavailable|coverage_|missing_observation/);
    assert.ok(!messages[0].includes(manifest.organizationId));
    console.log('Verified monitor receipts and detected an empty archive bucket');

    async function checkRecovery(entry, bytes) {
      const recovered = [];
      await recoverFileBackup(
        store,
        entry,
        new WritableStream({
          write(chunk) {
            recovered.push(chunk);
          },
        })
      );
      assert.deepEqual(Buffer.concat(recovered), bytes);
    }

    const draftDocumentId = randomUUID();
    sql(`insert into public.client_documents (id, organization_id, client_id, type_key, title, document_group)
      values ('${draftDocumentId}', '${organizationId}', '${clientId}', 'decision_training', 'Decizie', 'documentation_set')`);
    const db = adminClient(adminEnv, undefined, { id: owner, platformAdmin: false });
    const queued = [];
    const saves = ['1.1_decision_training', '1.3_decision_first_aid'].map((name) =>
      readFileSync(`../../packages/document-engine/templates/${name}.docx`)
    );
    let draft;
    for (const bytes of saves) {
      const id = await publishDraft(
        { publisher: () => ({ db, storage: files, enqueue: (id) => queued.push(id) }) },
        { userId: owner, createdBy: owner, organizationId },
        { documentId: draftDocumentId, clientId, revision: 1, draft },
        {},
        bytes
      );
      if (draft) assert.equal(id, draft.id);
      draft = (
        await db
          .from('document_revisions')
          .select('id,docx_path')
          .eq('id', id)
          .single()
          .throwOnError()
      ).data;
    }
    assert.equal(queued.length, 2);
    for (const id of queued.toReversed()) assert.equal((await deliver(id)).explicitAcks.length, 1);
    const drafts = await Array.fromAsync(listFileBackups(store, organizationId));
    for (const [index, id] of queued.entries()) {
      const entry = drafts.find((item) => item.manifest?.versionId === id).manifest;
      assert.equal(entry.sourceId, draft.id);
      assert.equal(entry.fileRole, 'draft-word');
      assert.equal(entry.revision, index + 1);
      await checkRecovery(entry, saves[index]);
    }
    console.log('Recovered both saves of one draft after delivering the newer version first');

    const statementId = randomUUID();
    const uploadId = randomUUID();
    const shared = `${organizationId}/in_123-${uploadId}.pdf`;
    const statement = `${organizationId}/${clientId}/work-accidents/${randomUUID()}/statements/${statementId}/typed-copy-1234abcd.pdf`;
    await files.writeBillingInvoice(shared, before);
    await assert.rejects(files.writeBillingInvoice(shared, first));
    const invoice = sql(`
      insert into public.billing_invoices (stripe_invoice_id, organization_id, stripe_account, kind,
        amount_cents, currency, issued_at, oblio_series, oblio_number, oblio_link)
      values ('in_123', '${organizationId}', 'acct_Test', 'invoice', 100, 'eur', now(),
        'SSM', '1', 'https://example.test/1');
      select backup_version_id from public.publish_billing_invoice_pdf(
        '${organizationId}', 'in_123', '${uploadId}', '${digest(before)}', ${before.length}
      )`);
    await files.writeClientFile(shared, first, 'application/pdf');
    await files.writeStatementObject(statement, signed, 'application/pdf');
    const image = readFileSync('../app/public/brand/favicon.png');
    const imagePath = organizationId + '/evidence.png';
    await files.writeClientFile(imagePath, image, 'image/png');
    const sources = [
      ['invoice', 'in_123', 'billing-invoices', shared, before, 'application/pdf'],
      ['client-file', randomUUID(), 'client-files', shared, first, 'application/pdf'],
      ['typed-copy', statementId, 'work-accident-statements', statement, signed, 'application/pdf'],
      ['accident-evidence', randomUUID(), 'client-files', imagePath, image, 'image/png'],
    ];
    for (const [role, sourceId, , key, bytes, type] of sources) {
      const id =
        role === 'invoice'
          ? invoice
          : sql(`select private.register_file_backup('${organizationId}', '${role}', '${sourceId}',
        1, '${key}', '${digest(bytes)}', ${bytes.length}, '${type}')`);
      assert.equal((await deliver(id)).explicitAcks.length, 1);
    }
    const inventory = await Array.fromAsync(listFileBackups(store, organizationId));
    for (const [, sourceId, sourceBucket, key, bytes, type] of sources) {
      const entry = inventory.find((item) => item.manifest?.sourceId === sourceId).manifest;
      assert.equal(entry.bucket, sourceBucket);
      assert.equal(entry.contentType, type);
      await checkRecovery(entry, bytes);
      await assert.rejects(reader.download(sourceBucket, key));
    }
    console.log('Recovered all four source buckets, including different bytes at the same path');

    const documentId = randomUUID();
    const revisionId = randomUUID();
    const sendId = randomUUID();
    sql(`
      insert into public.client_documents (id, organization_id, client_id, type_key, title, document_group, owners_only)
      values ('${documentId}', '${organizationId}', '${clientId}', 'service_contract', 'Contract', 'other', true);
      insert into public.document_revisions (id, organization_id, document_id, revision, docx_path, status, issued_at, docx_sha256)
      values ('${revisionId}', '${organizationId}', '${documentId}', 1, '${organizationId}/contract.docx', 'issued', now(), repeat('a',64));
      insert into public.service_contract_sends (id, organization_id, document_id, revision_id, sent_to, token_hash, return_uploads, return_expires_at)
      values ('${sendId}', '${organizationId}', '${documentId}', '${revisionId}', 'lead@example.test', '${digest(sendId)}', 1, now()+interval '1 day');
    `);
    const memberToken = jwt('authenticated', owner);
    const member = createDataClient({
      env,
      get: () => memberToken,
      req: { raw: new Request(API_URL) },
    });
    const issued = async () => issuedOf(await readDocument(member, documentId));
    const ids = [];
    const publisher = {
      db,
      storage: files,
      enqueue: (id) => ids.push(id),
    };
    const target = { documentId, clientId, organizationId };
    await recordSignedCopy(
      { ...publisher, db: adminClient(adminEnv) },
      {
        ...target,
        revision: await issued(),
        bytes: before,
        sendId,
        tokenHash: digest(sendId),
        attempt: 1,
      }
    );
    const received = await issued();
    const receivedPath = received.document_signed_copies.storage_path;
    const ownerFiles = supabase(env, memberToken);
    assert.equal(
      digest(await new Response(await ownerFiles.download('documents', receivedPath)).bytes()),
      digest(before)
    );
    const attempts = [first, signed];
    const results = await Promise.allSettled(
      attempts.map((bytes) =>
        recordSignedCopy(publisher, {
          ...target,
          revision: received,
          bytes,
          memberId: owner,
        })
      )
    );
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.find((result) => result.status === 'rejected').reason.code, 'conflict');
    assert.equal(ids.length, 2);
    const winner = attempts[results.findIndex((result) => result.status === 'fulfilled')];
    const current = await issued();
    assert.equal(current.document_signed_copy_counts.attachments, 2);
    assert.equal(current.document_signed_copies.sha256, digest(winner));
    await assert.rejects(ownerFiles.download('documents', receivedPath));
    await removeSignedCopy(
      member,
      { publisher: () => publisher },
      { userId: owner, organizationId, createdBy: owner },
      documentId
    );
    await assert.rejects(
      ownerFiles.download('documents', current.document_signed_copies.storage_path)
    );

    for (const id of ids.reverse()) assert.equal((await deliver(id)).explicitAcks.length, 1);
    const copies = (await Array.fromAsync(listFileBackups(store, organizationId)))
      .map((item) => item.manifest)
      .filter((item) => item.sourceId === revisionId);
    assert.equal(copies.length, 2);
    for (const [index, bytes] of [before, winner].entries()) {
      const copy = copies.find((item) => item.revision === index + 1);
      assert.equal(copy.fileRole, 'signed-copy');
      await checkRecovery(copy, bytes);
    }
    console.log(
      'Raced two signed replacements, removed the winner and recovered both commits newest first'
    );

    const workplaceId = randomUUID();
    const planId = randomUUID();
    sql(`insert into public.client_workplaces (id, organization_id, client_id, name, kind)
      values ('${workplaceId}', '${organizationId}', '${clientId}', 'Atelier', 'fixed_space')`);
    const planIds = [];
    const writer = {
      db,
      storage: files,
      member: { userId: owner, organizationId },
      enqueue: (id) => planIds.push(id),
    };
    const plan = { planId, workplaceId, clientId, previous: null };
    const scene = {
      version: 1,
      meta: { levelTitle: 'Parter', paperFormat: 'A4' },
      postingPoints: [],
    };
    const lostResponse = {
      rpc: (...args) => ({
        async single() {
          await db
            .rpc(...args)
            .single()
            .throwOnError();
          const previous = await readPlan(member, planId);
          await publishPlan(writer, { ...plan, previous }, scene, first);
          await assert.rejects(ownerFiles.download('documents', previous.pdf_path));
          return { error: { code: '' }, status: 0 };
        },
      }),
    };
    await assert.rejects(publishPlan({ ...writer, db: lostResponse }, plan, scene, before), {
      code: 'service_unavailable',
    });
    const latest = await readPlan(member, planId);
    assert.equal(latest.version, 2);
    assert.equal(
      digest(await new Response(await ownerFiles.download('documents', latest.pdf_path)).bytes()),
      digest(first)
    );
    await removePlan(writer, latest);
    await assert.rejects(ownerFiles.download('documents', latest.pdf_path));
    await assert.rejects(publishPlan(writer, plan, scene, signed), { code: 'conflict' });
    assert.equal(planIds.length, 1);
    assert.equal((await deliver(planIds[0])).explicitAcks.length, 1);
    const due = await reader.rpc('dispatch_file_backups', { p_limit: 100 });
    assert.equal(due.length, 1);
    assert.equal((await deliver(due[0].version_id)).explicitAcks.length, 1);
    const posters = (await Array.fromAsync(listFileBackups(store, organizationId)))
      .map((item) => item.manifest)
      .filter((item) => item.sourceId === planId);
    assert.equal(posters.length, 2);
    for (const [index, bytes] of [before, first].entries()) {
      const poster = posters.find((item) => item.revision === index + 1);
      assert.equal(poster.fileRole, 'evacuation-plan');
      await checkRecovery(poster, bytes);
    }
    await dispatch();
    assert.equal(
      sql(`select count(*) from private.file_backup_retirements r
      join private.file_backup_versions v using (version_id)
      where v.source_id = '${planId}' and r.marker_verified_at is not null`),
      '2'
    );
    const cleanup = await removeDeferredFiles(adminEnv);
    assert.equal(cleanup.removed, cleanup.due);
    assert.equal(cleanup.invalid, 0);
    assert.equal(
      sql(`select count(*) from private.deferred_file_removals r
        join private.file_backup_versions v using (bucket, path)
        where v.source_id = '${planId}' and r.removed_at is not null`),
      '2'
    );
    for (const { path } of posters) await assert.rejects(files.readDocument(path));
    assert.equal(digest(await files.readDocument(draft.docx_path)), digest(saves[1]));
    console.log('Recovered both deleted plan PDFs and removed the retired sources through the API');
  } finally {
    await mf.dispose();
  }
}

try {
  console.log('Isolated Supabase project:', project);
  mkdirSync(join(dir, 'supabase'));
  cpSync('../../supabase/migrations', join(dir, 'supabase/migrations'), { recursive: true });
  writeFileSync(
    join(dir, 'supabase/config.toml'),
    `project_id = "${project}"
[api]
port = 57431
[db]
port = 57432
shadow_port = 57430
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
  } catch {
    console.error('Could not remove isolated project', project);
    process.exitCode = 1;
  }
  rmSync(dir, { recursive: true, force: true });
}
