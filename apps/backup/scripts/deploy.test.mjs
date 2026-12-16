import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { expect, it } from 'vitest';

function token(role) {
  return (
    'header.' +
    Buffer.from(JSON.stringify({ role, exp: 4102444800 })).toString('base64url') +
    '.signature'
  );
}

function deploy(overrides) {
  const root = mkdtempSync(join(tmpdir(), 'backup-deploy-'));
  const cwd = join(root, 'apps/backup');
  const config = join(root, 'apps/api/wrangler.jsonc');
  try {
    for (const dir of ['apps/backup', 'apps/api', 'supabase'])
      mkdirSync(join(root, dir), { recursive: true });
    copyFileSync('../api/wrangler.jsonc', config);
    copyFileSync('../../supabase/config.toml', join(root, 'supabase/config.toml'));
    writeFileSync(
      join(cwd, 'curl'),
      `#!/bin/bash
if [[ "$*" == *database/query* ]]; then echo "[{\\"recording\\":$RECORDING}]"; else echo '[]'; fi
`,
      { mode: 0o700 }
    );
    writeFileSync(
      join(cwd, 'wrangler'),
      `#!/bin/bash
case "$1" in
  queues) echo "Consumers: worker:$CONSUMER";;
  deployments) echo '{"versions":[{"version_id":"tested","percentage":100}]}';;
  deploy) while [[ "$#" -gt 1 ]]; do shift; done; jq -r 'keys[]' "$1";;
esac
`,
      { mode: 0o700 }
    );
    const result = spawnSync('bash', [resolve('scripts/deploy.sh')], {
      cwd,
      encoding: 'utf8',
      env: {
        PATH: cwd + ':' + process.env.PATH,
        TARGET: 'production',
        CLOUDFLARE_ENV: '',
        SUPABASE_ACCESS_TOKEN: 'fake',
        SUPABASE_URL: 'https://auth.ssmusor.ro',
        SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fake',
        CLOUDFLARE_ACCOUNT_ID: 'account',
        CLOUDFLARE_API_TOKEN: 'fake',
        COPIER_TOKEN: token('file_backup_copier'),
        DISPATCHER_TOKEN: token('file_backup_dispatcher'),
        BACKUP_PHASE: 'active',
        TESTED_COPIER_VERSION: 'tested',
        RECORDING: 'true',
        CONSUMER: 'ssm-usor-backup',
        ...overrides,
      },
    });
    return {
      ok: result.status === 0,
      bindings: result.stdout,
      producer: readFileSync(config, 'utf8').includes('FILE_BACKUPS'),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

it.each([
  { TARGET: 'non-prod' },
  { CLOUDFLARE_ENV: 'non-prod' },
  { BACKUP_PHASE: '' },
  { BACKUP_PHASE: 'deferred' },
  { RECORDING: 'false' },
  { CONSUMER: 'wrong' },
  { TESTED_COPIER_VERSION: 'old' },
  { COPIER_TOKEN: '' },
  { DISPATCHER_TOKEN: token('service_role') },
])('blocks production deployment with %j', (options) => {
  expect(deploy(options)).toEqual({ ok: false, bindings: '', producer: false });
});

it('keeps an explicit deferral inert and deploys a consumer before either producer', () => {
  expect(
    deploy({ BACKUP_PHASE: 'deferred', RECORDING: 'false', COPIER_TOKEN: '', DISPATCHER_TOKEN: '' })
  ).toEqual({ ok: true, bindings: '', producer: false });
  expect(deploy({ BACKUP_PHASE: 'consumer', RECORDING: 'false' })).toEqual({
    ok: true,
    bindings: 'COPIER_TOKEN\nSUPABASE_PUBLISHABLE_KEY\nSUPABASE_URL\n',
    producer: false,
  });
  expect(deploy({})).toEqual({
    ok: true,
    bindings: 'DISPATCHER_TOKEN\nSUPABASE_PUBLISHABLE_KEY\nSUPABASE_URL\n',
    producer: true,
  });
});
