import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { DEPLOYABLE_APPS, selectAffected } from './select-affected.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('docs and skills changes run light validation only and deploy nothing', () => {
  const res = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['docs/ci-cd.md', '.agents/skills/pr/SKILL.md'],
    mode: 'pr',
  });
  assert.equal(res.code, false);
  assert.equal(res.has_deployable, false);
  assert.deepEqual(res.projects, []);
  assert.deepEqual(res.generators, []);
  assert.equal(res.test_app, false);
  assert.equal(res.test_api, false);
  assert.deepEqual(res.test_other_packages, []);
});

test('marketing-only changes select only marketing build and tests', () => {
  const res = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['apps/marketing/src/content/blog/new-post.md'],
  });
  assert.deepEqual(res.projects, ['marketing']);
  assert.equal(res.has_deployable, true);
  assert.equal(res.database_migrations, false);
  assert.equal(res.database_config, false);
  assert.equal(res.database_checks, false);
  assert.equal(res.templates, false);
  assert.equal(res.test_app, false);
  assert.equal(res.test_api, false);
  assert.deepEqual(res.test_other_packages, ['@ssm-usor/marketing']);
  assert.deepEqual(res.generators, ['help-topics']);
  assert.equal(res.app_flows, false);
  assert.equal(res.portal_flows, false);
});

test('unit-test and flow-only changes skip deploys while hosted e2e specs keep deploying', () => {
  const unitOnly = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['apps/app/src/features/employees/employees.test.tsx'],
  });
  assert.deepEqual(unitOnly.projects, []);
  assert.equal(unitOnly.has_deployable, false);
  assert.equal(unitOnly.test_app, true);
  assert.equal(unitOnly.app_flows, false);

  const flowOnly = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['apps/portal/e2e/flows/sign-in.spec.ts'],
  });
  assert.deepEqual(flowOnly.projects, []);
  assert.equal(flowOnly.portal_flows, true);
  assert.equal(flowOnly.app_flows, false);

  const hostedE2e = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['apps/app/e2e/app.spec.ts'],
  });
  assert.deepEqual(hostedE2e.projects, ['app']);
  assert.equal(hostedE2e.has_deployable, true);
});

test('small workers isolate contract deploys while all contract dependents still run tests', () => {
  const billing = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['packages/contracts/src/billing.ts'],
  });
  assert.deepEqual(billing.projects, ['api', 'app', 'portal', 'admin', 'legislation']);
  assert.equal(billing.pdf, false);
  assert.equal(billing.mail, false);
  assert.equal(billing.sms, false);
  assert.equal(billing.marketing, false);
  assert.equal(billing.test_api, true);
  assert.equal(billing.test_app, true);
  assert.ok(billing.test_other_packages.includes('@ssm-usor/marketing'));
  assert.ok(billing.test_other_packages.includes('@ssm-usor/evacuation-plan'));
  assert.ok(billing.test_other_packages.includes('@ssm-usor/document-engine'));

  const indexEdit = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['packages/contracts/src/index.ts'],
  });
  assert.equal(indexEdit.pdf, true);

  const mailContract = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['packages/contracts/src/mail.ts'],
  });
  assert.equal(mailContract.mail, true);
  assert.equal(mailContract.sms, false);
  assert.equal(mailContract.pdf, false);

  const riskLevels = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['packages/contracts/src/risk-levels.ts'],
  });
  assert.equal(riskLevels.marketing, true);
  assert.equal(riskLevels.pdf, false);
});

test('database migrations, config, tests, API runtime, and templates are handled accurately', () => {
  const migration = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['supabase/migrations/20261219000000_add_index.sql'],
    readMigrationDiff: () => '+create index idx_foo on public.clients (id);',
  });
  assert.equal(migration.database_migrations, true);
  assert.equal(migration.database_config, false);
  assert.equal(migration.database_checks, true);
  assert.equal(migration.templates, false);
  assert.equal(migration.test_api, true);
  assert.deepEqual(migration.projects, []);

  const templateMigration = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['supabase/migrations/20261219000001_templates.sql'],
    readMigrationDiff: () => '+ALTER TABLE public.DOCUMENT_TEMPLATE_VERSIONS ADD COLUMN x text;',
  });
  assert.equal(templateMigration.templates, true);

  const unreadableMigration = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['supabase/migrations/20261219000002_unknown.sql'],
    readMigrationDiff: () => null,
  });
  assert.equal(unreadableMigration.templates, true);

  const configOnly = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['supabase/config.toml'],
  });
  assert.equal(configOnly.database_migrations, false);
  assert.equal(configOnly.database_config, true);
  assert.equal(configOnly.database_checks, true);

  const pgtapOnly = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['supabase/tests/rls_clients.sql'],
  });
  assert.equal(pgtapOnly.has_deployable, false);
  assert.equal(pgtapOnly.database_checks, true);

  const apiRuntime = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['apps/api/src/index.ts'],
  });
  assert.deepEqual(apiRuntime.projects, ['api']);
  assert.equal(apiRuntime.database_checks, true);
  assert.equal(apiRuntime.templates, false);

  const templateFile = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['packages/document-engine/templates/manifest.json'],
  });
  assert.equal(templateFile.templates, true);
  assert.equal(templateFile.convert_templates, true);
  assert.equal(templateFile.test_app, true);
});

test('filter and blog workflow edits run marketing tests without deploying everything', () => {
  const filters = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['.github/filters.yml'],
    mode: 'pr',
  });
  assert.deepEqual(filters.projects, []);
  assert.deepEqual(filters.test_other_packages, ['@ssm-usor/marketing']);

  const blogWorkflow = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['.github/workflows/blog-deploy.yml'],
    mode: 'deploy',
  });
  assert.deepEqual(blogWorkflow.projects, []);
  assert.deepEqual(blogWorkflow.test_other_packages, ['@ssm-usor/marketing']);

  const prWorkflowOnDeploy = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['.github/workflows/pull-request.yml'],
    mode: 'deploy',
  });
  assert.deepEqual(prWorkflowOnDeploy.projects, []);

  const prWorkflowOnPr = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['.github/workflows/pull-request.yml'],
    mode: 'pr',
  });
  assert.deepEqual(prWorkflowOnPr.projects, DEPLOYABLE_APPS);
});

test('packages/ui and design-tokens do not leak into api or marketing through evacuation-plan', () => {
  const ui = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['packages/ui/src/button.tsx'],
  });
  assert.deepEqual(ui.projects, ['app', 'portal', 'admin']);
  assert.equal(ui.marketing, false);
  assert.equal(ui.api, false);

  const tokens = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['packages/design-tokens/src/tokens.css'],
  });
  assert.deepEqual(tokens.projects, ['app', 'portal', 'admin', 'marketing', 'help']);
  assert.equal(tokens.api, false);

  const poster = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['packages/evacuation-plan/src/poster.ts'],
  });
  assert.deepEqual(poster.projects, ['api', 'app', 'marketing']);
});

test('lockfile, setup action, everything, and only modes behave conservatively', () => {
  const lockfile = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['pnpm-lock.yaml'],
  });
  assert.deepEqual(lockfile.projects, DEPLOYABLE_APPS);
  assert.deepEqual(lockfile.generators, [
    'api',
    'routes',
    'portal-i18n',
    'citations',
    'help-topics',
  ]);

  const setupAction = selectAffected({
    repoRoot: REPO_ROOT,
    changedFiles: ['.github/actions/setup/action.yml'],
  });
  assert.deepEqual(setupAction.projects, DEPLOYABLE_APPS);

  const onlyMarketing = selectAffected({
    repoRoot: REPO_ROOT,
    everything: true,
    only: 'marketing',
  });
  assert.deepEqual(onlyMarketing.projects, ['marketing']);
  assert.equal(onlyMarketing.database_migrations, false);
  assert.equal(onlyMarketing.templates, false);
});

test('every deployable app selects itself on its own runtime source', () => {
  for (const app of DEPLOYABLE_APPS) {
    const res = selectAffected({
      repoRoot: REPO_ROOT,
      changedFiles: [`apps/${app}/src/index.ts`],
    });
    assert.ok(res.projects.includes(app), `expected apps/${app}/src/index.ts to select ${app}`);
  }
});
