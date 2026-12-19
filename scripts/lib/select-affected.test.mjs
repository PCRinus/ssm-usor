import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'node:test';

import { diffLockfileImporters, parsePnpmLockfile } from './lockfile-diff.mjs';
import { DEPLOYABLE_APPS, selectAffected } from './select-affected.mjs';

const repoRoot = resolve(import.meta.dirname, '../..');

const baseLock = `lockfileVersion: '9.0'

settings:
  autoInstallPeers: true

importers:

  .:
    devDependencies:
      eslint:
        specifier: ^10.0.0
        version: 10.0.0

  apps/marketing:
    dependencies:
      astro:
        specifier: ^7.0.0
        version: 7.0.0

  packages/observability:
    dependencies:
      posthog-js:
        specifier: 1.0.0
        version: 1.0.0

packages:

  eslint@10.0.0:
    resolution: {integrity: sha512-aaa}

  astro@7.0.0:
    resolution: {integrity: sha512-bbb}

  posthog-js@1.0.0:
    resolution: {integrity: sha512-ccc}

  subdep@1.0.0:
    resolution: {integrity: sha512-ddd}

snapshots:

  eslint@10.0.0: {}

  astro@7.0.0:
    dependencies:
      subdep: 1.0.0

  posthog-js@1.0.0: {}

  subdep@1.0.0: {}
`;

test('lockfile diff isolates a single workspace dependency bump', () => {
  const after = baseLock
    .replace('version: 1.0.0', 'version: 1.1.0')
    .replace('posthog-js@1.0.0:', 'posthog-js@1.1.0:')
    .replace('posthog-js@1.0.0: {}', 'posthog-js@1.1.0: {}');
  assert.deepEqual(diffLockfileImporters(baseLock, after), {
    global: false,
    importers: ['packages/observability'],
  });
});

test('lockfile diff detects transitive snapshot changes for the owning workspace only', () => {
  const after = baseLock.replace(
    'resolution: {integrity: sha512-ddd}',
    'resolution: {integrity: sha512-eee}'
  );
  assert.deepEqual(diffLockfileImporters(baseLock, after), {
    global: false,
    importers: ['apps/marketing'],
  });
});

test('lockfile diff falls back to global when root importer or settings change', () => {
  const rootChanged = baseLock.replace(
    'resolution: {integrity: sha512-aaa}',
    'resolution: {integrity: sha512-zzz}'
  );
  assert.equal(diffLockfileImporters(baseLock, rootChanged).global, true);
  assert.equal(diffLockfileImporters(null, baseLock).global, true);
  assert.equal(parsePnpmLockfile('not a lockfile'), null);
});

test('docs and skills changes run light validation only and deploy nothing', () => {
  const res = selectAffected({
    repoRoot,
    changedFiles: ['.agents/skills/open-pencil/SKILL.md', 'docs/ci-cd.md'],
  });
  assert.equal(res.code, false);
  assert.deepEqual(res.projects, []);
  assert.equal(res.has_tests, false);
  assert.equal(res.app_flows, false);
  assert.equal(res.portal_flows, false);
  assert.equal(res.database_checks, false);
  assert.deepEqual(res.generators, []);
});

test('marketing-only changes select only marketing build and tests', () => {
  const res = selectAffected({
    repoRoot,
    changedFiles: ['apps/marketing/src/layouts/FluxLayout.astro', 'apps/marketing/src/worker.ts'],
  });
  assert.equal(res.code, true);
  assert.deepEqual(res.projects, ['marketing']);
  assert.equal(res.test_app, false);
  assert.equal(res.test_api, false);
  assert.equal(res.test_document_engine, false);
  assert.deepEqual(res.test_other_packages, ['@ssm-usor/marketing']);
  assert.equal(res.app_flows, false);
  assert.equal(res.portal_flows, false);
  assert.equal(res.convert_templates, false);
  assert.deepEqual(res.generators, []);
});

test('test-only and e2e changes run tests or flows without deploying apps', () => {
  const unit = selectAffected({
    repoRoot,
    changedFiles: ['apps/api/src/modules/billing/handlers.test.ts'],
  });
  assert.deepEqual(unit.projects, []);
  assert.equal(unit.test_api, true);
  assert.equal(unit.test_app, false);
  assert.equal(unit.app_flows, false);

  const flow = selectAffected({
    repoRoot,
    changedFiles: ['apps/app/e2e/flows/setup-guide.spec.ts'],
  });
  assert.deepEqual(flow.projects, []);
  assert.equal(flow.app_flows, true);
  assert.equal(flow.portal_flows, false);
});

test('contract file changes only select consumers that import those symbols', () => {
  const mailContract = selectAffected({
    repoRoot,
    changedFiles: ['packages/contracts/src/mail.ts', 'packages/contracts/src/mail.test.ts'],
  });
  assert.deepEqual(mailContract.projects, ['api', 'mail']);
  assert.equal(mailContract.pdf, false);
  assert.equal(mailContract.portal, false);
  assert.equal(mailContract.admin, false);
  assert.equal(mailContract.app, false);

  const marketingContract = selectAffected({
    repoRoot,
    changedFiles: ['packages/contracts/src/risk-levels.ts'],
  });
  assert.equal(marketingContract.marketing, true);
  assert.equal(marketingContract.pdf, false);
  assert.equal(marketingContract.mail, false);

  const backupContract = selectAffected({
    repoRoot,
    changedFiles: ['packages/contracts/src/backups.ts'],
  });
  assert.deepEqual(backupContract.projects, ['api']);
  assert.ok(backupContract.test_other_packages.includes('@ssm-usor/backup'));

  const pdfContract = selectAffected({
    repoRoot,
    changedFiles: ['packages/contracts/src/signer.ts'],
  });
  assert.equal(pdfContract.pdf, true);
  assert.equal(pdfContract.api, true);
  assert.equal(pdfContract.portal, false);
  assert.equal(pdfContract.mail, false);
});

test('client-contracts.gen.ts only selects the client whose fingerprint changed', () => {
  const before = `export const clientContractFingerprints = {\n  app: 'aaa',\n  portal: 'bbb',\n} as const;\n`;
  const after = `export const clientContractFingerprints = {\n  app: 'ccc',\n  portal: 'bbb',\n} as const;\n`;
  const res = selectAffected({
    repoRoot,
    changedFiles: ['packages/contracts/src/client-contracts.gen.ts', 'apps/api/openapi.json'],
    clientContractsBefore: before,
    clientContractsAfter: after,
  });
  assert.deepEqual(res.projects, ['api', 'app']);
  assert.equal(res.portal, false);
  assert.equal(res.admin, false);
});

test('database migrations, config, tests, and templates are separated cleanly', () => {
  const pgTapOnly = selectAffected({
    repoRoot,
    changedFiles: ['supabase/tests/radar.test.sql'],
  });
  assert.equal(pgTapOnly.database_checks, true);
  assert.equal(pgTapOnly.database_migrations, false);
  assert.equal(pgTapOnly.database_config, false);
  assert.equal(pgTapOnly.templates, false);
  assert.deepEqual(pgTapOnly.projects, []);

  const normalMigration = selectAffected({
    repoRoot,
    changedFiles: ['supabase/migrations/20261219_add_column.sql'],
    migrationDiff: '+alter table public.organizations add column foo text;',
  });
  assert.equal(normalMigration.database_migrations, true);
  assert.equal(normalMigration.database_config, false);
  assert.equal(normalMigration.database_checks, true);
  assert.equal(normalMigration.templates, false);

  const templateMigration = selectAffected({
    repoRoot,
    changedFiles: ['supabase/migrations/20261219_template_rpc.sql'],
    migrationDiff: '+create or replace function public.register_built_in_template_version() ...',
  });
  assert.equal(templateMigration.templates, true);

  const configOnly = selectAffected({
    repoRoot,
    changedFiles: ['supabase/config.toml'],
  });
  assert.equal(configOnly.database_config, true);
  assert.equal(configOnly.database_migrations, false);
  assert.equal(configOnly.database_checks, true);
});

test('unrelated workflow edits do not deploy applications', () => {
  const res = selectAffected({
    repoRoot,
    changedFiles: ['.github/workflows/pull-request.yml', '.github/workflows/blog-draft.yml'],
  });
  assert.deepEqual(res.projects, []);
  assert.equal(res.code, true);
  assert.equal(res.database_backup, true);
  assert.equal(res.database_migrations, false);
});

test('packages/ui does not deploy marketing while evacuation-plan poster does', () => {
  const uiChange = selectAffected({
    repoRoot,
    changedFiles: ['packages/ui/src/components/button.tsx'],
  });
  assert.deepEqual(uiChange.projects, ['app', 'portal', 'admin']);
  assert.equal(uiChange.marketing, false);

  const posterChange = selectAffected({
    repoRoot,
    changedFiles: ['packages/evacuation-plan/src/poster.ts'],
  });
  assert.equal(posterChange.marketing, true);
  assert.equal(posterChange.app, true);
  assert.equal(posterChange.api, false);

  const editorChange = selectAffected({
    repoRoot,
    changedFiles: ['packages/evacuation-plan/src/editor/Canvas.tsx'],
  });
  assert.equal(editorChange.app, true);
  assert.equal(editorChange.marketing, false);
  assert.equal(editorChange.api, false);
});

test('everything and only modes work as expected', () => {
  const all = selectAffected({ repoRoot, everything: true });
  assert.deepEqual(all.projects, DEPLOYABLE_APPS);
  assert.equal(all.database_migrations, true);
  assert.equal(all.database_config, true);
  assert.equal(all.templates, true);
  assert.equal(all.typecheck_all, true);

  const marketingOnly = selectAffected({ repoRoot, only: 'marketing' });
  assert.deepEqual(marketingOnly.projects, ['marketing']);
  assert.equal(marketingOnly.api, false);
  assert.equal(marketingOnly.database_migrations, false);
});

test('every deployable app selects itself for its own runtime source and contracts', () => {
  for (const app of DEPLOYABLE_APPS) {
    const res = selectAffected({
      repoRoot,
      changedFiles: [`apps/${app}/package.json`],
    });
    assert.ok(
      res.projects.includes(app),
      `expected ${app} to be selected for apps/${app}/package.json`
    );
  }
});
