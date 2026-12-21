import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEPLOYABLE_APPS = [
  'api',
  'app',
  'portal',
  'admin',
  'mail',
  'sms',
  'pdf',
  'legislation',
  'marketing',
  'help',
];

const DEPLOYABLE_APP_SET = new Set(DEPLOYABLE_APPS);
const SHARDED_TEST_PACKAGES = new Set(['@ssm-usor/app', '@ssm-usor/api']);
const ALL_GENERATORS = ['api', 'routes', 'portal-i18n', 'citations', 'help-topics'];

const GLOBAL_BUILD_FILES = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  '.npmrc',
  '.nvmrc',
  'tsconfig.base.json',
  'turbo.json',
]);

const GLOBAL_DEPLOY_WORKFLOW_PREFIXES = [
  '.github/workflows/deploy-environment.yml',
  '.github/actions/setup/',
  '.github/actions/setup-wrangler/',
  '.github/actions/deployment-message/',
];

const PR_WIDE_VALIDATION_PATHS = [
  '.github/workflows/pull-request.yml',
  '.github/actions/validate/',
  'scripts/select-affected.mjs',
  'scripts/lib/select-affected.mjs',
  'scripts/check-generated.mjs',
];

const BLOG_TEST_TRIGGER_FILES = new Set([
  '.github/filters.yml',
  '.github/workflows/deploy-environment.yml',
  '.github/workflows/deploy-production.yml',
  '.github/workflows/blog-deploy.yml',
  '.github/workflows/blog-publish.yml',
]);

const SMALL_APP_CONTRACT_PATTERNS = {
  pdf: /^packages\/contracts\/src\/(?:index|pdf|signer[^/]*|extractor[^/]*)\.ts$/,
  mail: /^packages\/contracts\/src\/(?:mail|romanian)\.ts$/,
  sms: /^packages\/contracts\/src\/(?:sms|romanian)\.ts$/,
  marketing:
    /^packages\/contracts\/src\/(?:free-tool-feedback|plan-copy|risk-levels|romanian)\.ts$/,
};

// The marketing build runs these after Astro, so they can fail it.
const MARKETING_BUILD_SCRIPTS =
  /^apps\/marketing\/scripts\/(?:check-build|lib\/(?:builtSite|metaDescriptions|pageDates))\.ts$/;

const TEMPLATE_MIGRATION_TOKEN =
  /document_templates|document_template_versions|template_version_legal_changes|register_built_in_template_version|document-templates/i;

export function loadWorkspaceGraph(repoRoot) {
  const byDir = new Map();
  const byName = new Map();

  for (const group of ['apps', 'packages']) {
    const groupDir = join(repoRoot, group);
    if (!existsSync(groupDir)) continue;
    for (const entry of readdirSync(groupDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pkgJsonPath = join(groupDir, entry.name, 'package.json');
      if (!existsSync(pkgJsonPath)) continue;
      const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
      const dir = `${group}/${entry.name}`;
      const runtimeDeps = Object.keys(pkg.dependencies ?? {}).filter((d) =>
        d.startsWith('@ssm-usor/')
      );
      const devDeps = Object.keys(pkg.devDependencies ?? {}).filter((d) =>
        d.startsWith('@ssm-usor/')
      );
      const info = {
        name: pkg.name,
        dir,
        appId: group === 'apps' ? entry.name : null,
        hasTest: Boolean(pkg.scripts?.test),
        runtimeDeps,
        allDeps: [...new Set([...runtimeDeps, ...devDeps])],
      };
      byDir.set(dir, info);
      byName.set(info.name, info);
    }
  }

  return { byDir, byName };
}

function isHostedE2eFile(file) {
  if (file === 'apps/app/e2e/api.spec.ts') return false;
  if (file.startsWith('apps/api/e2e/')) return true;
  if (file.startsWith('apps/app/e2e/') && !file.startsWith('apps/app/e2e/flows/')) return true;
  if (file.startsWith('apps/portal/e2e/') && !file.startsWith('apps/portal/e2e/flows/')) {
    return true;
  }
  return /^apps\/(?:api|app|portal)\/playwright\.config\.[cm]?[jt]s$/.test(file);
}

function isMarkdownContentFile(file) {
  return (
    file.startsWith('apps/help/src/content/') || file.startsWith('apps/marketing/src/content/')
  );
}

export function isNonRuntimeFile(file) {
  if (isHostedE2eFile(file)) return false;
  if (/\.test\.[cm]?[jt]sx?$/.test(file) || /\.spec\.[cm]?[jt]sx?$/.test(file)) return true;
  if (/(?:^|\/)(?:__tests__|e2e|fixtures)\//.test(file)) return true;
  if (/(?:^|\/)src\/test\//.test(file)) return true;
  if (/(?:^|\/)(?:vitest|playwright(?:\.[^/]+)?)\.config\.[cm]?[jt]s$/.test(file)) return true;
  if (file.endsWith('.md') && !isMarkdownContentFile(file)) return true;
  if (file.startsWith('apps/api/scripts/')) return true;
  if (file.startsWith('apps/marketing/scripts/')) return !MARKETING_BUILD_SCRIPTS.test(file);
  if (file.startsWith('packages/contracts/scripts/')) return true;
  if (file.startsWith('packages/document-engine/tools/ooxml/')) return true;
  if (file.startsWith('packages/document-engine/tools/import/') && file.endsWith('.py')) {
    return true;
  }
  return false;
}

function workspaceDirForFile(file, graph) {
  const parts = file.split('/');
  if (parts.length < 2) return null;
  const candidate = `${parts[0]}/${parts[1]}`;
  return graph.byDir.has(candidate) ? candidate : null;
}

function matchesPrefix(file, prefixes) {
  return prefixes.some((prefix) =>
    prefix.endsWith('/') ? file.startsWith(prefix) : file === prefix
  );
}

function isGlobalDeployFile(file) {
  return (
    GLOBAL_BUILD_FILES.has(file) ||
    file.startsWith('patches/') ||
    matchesPrefix(file, GLOBAL_DEPLOY_WORKFLOW_PREFIXES)
  );
}

function isPrWideValidationFile(file) {
  return matchesPrefix(file, PR_WIDE_VALIDATION_PATHS);
}

function isCodeFile(file) {
  return (
    file.startsWith('apps/') ||
    file.startsWith('packages/') ||
    file.startsWith('supabase/') ||
    file.startsWith('scripts/') ||
    file.startsWith('patches/') ||
    file.startsWith('.github/') ||
    file.startsWith('.lefthook/') ||
    GLOBAL_BUILD_FILES.has(file) ||
    file === 'orval.config.ts'
  );
}

function collectTestDependents(seedDirs, graph) {
  const reverse = new Map();
  for (const [dir, info] of graph.byDir) {
    for (const depName of info.allDeps) {
      const dep = graph.byName.get(depName);
      if (!dep) continue;
      let list = reverse.get(dep.dir);
      if (!list) {
        list = [];
        reverse.set(dep.dir, list);
      }
      list.push(dir);
    }
  }
  const visited = new Set(seedDirs);
  const queue = [...seedDirs];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const next of reverse.get(cur) ?? []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return visited;
}

function collectRuntimeAppsForFile(file, wsDir, graph) {
  const apps = new Set();

  if (wsDir === 'packages/contracts') {
    if (!file.startsWith('packages/contracts/src/')) {
      for (const app of [
        'api',
        'app',
        'portal',
        'admin',
        'mail',
        'sms',
        'pdf',
        'legislation',
        'marketing',
      ]) {
        apps.add(app);
      }
      return apps;
    }
    for (const app of ['api', 'app', 'portal', 'admin', 'legislation']) apps.add(app);
    for (const [app, pattern] of Object.entries(SMALL_APP_CONTRACT_PATTERNS)) {
      if (pattern.test(file)) apps.add(app);
    }
    return apps;
  }

  if (wsDir === 'packages/document-engine') {
    apps.add('api');
    apps.add('legislation');
    if (
      file === 'packages/document-engine/package.json' ||
      /^packages\/document-engine\/tsconfig[^/]*\.json$/.test(file) ||
      file === 'packages/document-engine/src/token-diff.ts'
    ) {
      apps.add('app');
      apps.add('admin');
    } else if (
      file === 'packages/document-engine/src/signing.ts' ||
      file === 'packages/document-engine/tools/import/signing.ro.json'
    ) {
      apps.add('app');
    }
    return apps;
  }

  const visited = new Set([wsDir]);
  const queue = [wsDir];
  while (queue.length > 0) {
    const cur = queue.shift();
    const curInfo = graph.byDir.get(cur);
    if (curInfo?.appId && DEPLOYABLE_APP_SET.has(curInfo.appId)) apps.add(curInfo.appId);
    for (const [consumerDir, info] of graph.byDir) {
      if (visited.has(consumerDir)) continue;
      if (!info.runtimeDeps.includes(curInfo?.name)) continue;
      // packages/ui reaches evacuation-plan's React editor only, not api's schema or marketing's SVG poster.
      if (cur === 'packages/ui' && consumerDir === 'packages/evacuation-plan') continue;
      visited.add(consumerDir);
      queue.push(consumerDir);
    }
  }
  return apps;
}

function selectGenerators(changedFiles) {
  const selected = new Set(['help-topics']);
  for (const file of changedFiles) {
    if (
      file.startsWith('apps/api/src/') ||
      file === 'apps/api/openapi.json' ||
      file === 'apps/api/scripts/generate-openapi.ts' ||
      file.startsWith('packages/contracts/src/') ||
      file.startsWith('packages/import/src/') ||
      file === 'orval.config.ts' ||
      file === 'scripts/generate-client-contracts.mjs' ||
      file === 'scripts/client-contract-fingerprint.mjs' ||
      file.startsWith('apps/app/src/api/generated/') ||
      file.startsWith('apps/portal/src/api/generated/')
    ) {
      selected.add('api');
    }
    if (
      /^apps\/(?:app|portal|admin)\/src\/routes\//.test(file) ||
      /^apps\/(?:app|portal|admin)\/src\/routeTree\.gen\.ts$/.test(file) ||
      /^apps\/(?:app|portal|admin)\/tsr\.config\./.test(file)
    ) {
      selected.add('routes');
    }
    if (file.startsWith('apps/portal/src/') || file === 'apps/portal/lingui.config.ts') {
      selected.add('portal-i18n');
    }
    if (
      file.startsWith('packages/document-engine/templates/') ||
      file.startsWith('packages/document-engine/scripts/') ||
      file.startsWith('packages/document-engine/tools/') ||
      file.startsWith('packages/document-engine/src/')
    ) {
      selected.add('citations');
    }
  }
  return ALL_GENERATORS.filter((name) => selected.has(name));
}

function buildResult({
  projects,
  database_migrations,
  database_config,
  database_checks,
  templates,
  pdf_signer,
  database_backup,
  code,
  generators,
  test_app,
  test_api,
  test_other_packages,
  app_flows,
  portal_flows,
  convert_templates,
  reasons,
}) {
  const orderedProjects = DEPLOYABLE_APPS.filter((app) => projects.has(app));
  const perApp = Object.fromEntries(DEPLOYABLE_APPS.map((app) => [app, projects.has(app)]));
  const has_deployable =
    orderedProjects.length > 0 || database_migrations || database_config || templates;

  return {
    projects: orderedProjects,
    has_deployable,
    ...perApp,
    database_migrations,
    database_config,
    database_checks,
    templates,
    pdf_signer,
    database_backup,
    code,
    generators,
    test_app,
    test_api,
    test_other_packages: [...test_other_packages].sort(),
    app_flows,
    portal_flows,
    convert_templates,
    reasons,
  };
}

export function selectAffected({
  repoRoot,
  changedFiles = [],
  everything = false,
  only = '',
  mode = 'deploy',
  readMigrationDiff = () => null,
}) {
  const graph = loadWorkspaceGraph(repoRoot);
  const allOtherTestPackages = [...graph.byDir.values()]
    .filter((info) => info.hasTest && !SHARDED_TEST_PACKAGES.has(info.name))
    .map((info) => info.name);

  if (only) {
    if (!DEPLOYABLE_APP_SET.has(only)) {
      throw new Error(
        `Unknown --only target "${only}". Expected one of: ${DEPLOYABLE_APPS.join(', ')}`
      );
    }
    const pkgName = `@ssm-usor/${only}`;
    const testOther = new Set(
      !SHARDED_TEST_PACKAGES.has(pkgName) && graph.byName.get(pkgName)?.hasTest ? [pkgName] : []
    );
    return buildResult({
      projects: new Set([only]),
      database_migrations: false,
      database_config: false,
      database_checks: only === 'api',
      templates: false,
      pdf_signer: only === 'pdf',
      database_backup: false,
      code: true,
      generators: ALL_GENERATORS,
      test_app: only === 'app',
      test_api: only === 'api',
      test_other_packages: testOther,
      app_flows: only === 'app' || only === 'api',
      portal_flows: only === 'portal' || only === 'api',
      convert_templates: only === 'pdf',
      reasons: [`only=${only}`],
    });
  }

  const normalizedFiles = [...new Set(changedFiles.filter(Boolean))];
  const globalDeployReasons = normalizedFiles.filter(isGlobalDeployFile);
  const prWideReasons = mode === 'pr' ? normalizedFiles.filter(isPrWideValidationFile) : [];

  if (everything || globalDeployReasons.length > 0 || prWideReasons.length > 0) {
    return buildResult({
      projects: new Set(DEPLOYABLE_APPS),
      database_migrations: true,
      database_config: true,
      database_checks: true,
      templates: true,
      pdf_signer: true,
      database_backup: true,
      code: true,
      generators: ALL_GENERATORS,
      test_app: true,
      test_api: true,
      test_other_packages: new Set(allOtherTestPackages),
      app_flows: true,
      portal_flows: true,
      convert_templates: true,
      reasons: everything ? ['everything=true'] : [...globalDeployReasons, ...prWideReasons].sort(),
    });
  }

  const projects = new Set();
  const changedWorkspaces = new Set();
  let database_migrations = false;
  let database_config = false;
  let database_checks = false;
  let templates = false;
  let pdf_signer = false;
  let database_backup = false;
  let code = false;
  let app_flows = false;
  let portal_flows = false;
  let convert_templates = false;
  let forceApiTests = false;
  let forceAppTests = false;
  let forceMarketingTests = false;
  let forceAllSplitTests = false;

  for (const file of normalizedFiles) {
    if (isCodeFile(file)) code = true;

    if (
      file === 'scripts/lib/vitest-projects.mjs' ||
      file === 'scripts/lib/vitest-projects.d.mts'
    ) {
      forceAllSplitTests = true;
    }

    if (BLOG_TEST_TRIGGER_FILES.has(file)) {
      forceMarketingTests = true;
    }

    if (file === 'orval.config.ts') {
      projects.add('app');
      projects.add('portal');
      changedWorkspaces.add('apps/app');
      changedWorkspaces.add('apps/portal');
    } else if (file === 'apps/api/openapi.json') {
      projects.add('api');
      projects.add('app');
      projects.add('portal');
      changedWorkspaces.add('apps/api');
      changedWorkspaces.add('apps/app');
      changedWorkspaces.add('apps/portal');
    }

    if (file.startsWith('supabase/migrations/')) {
      database_migrations = true;
      database_checks = true;
      forceApiTests = true;
      app_flows = true;
      portal_flows = true;
      const diff = readMigrationDiff(file);
      if (diff === null || TEMPLATE_MIGRATION_TOKEN.test(diff)) {
        templates = true;
      }
      continue;
    }
    if (file === 'supabase/config.toml') {
      database_config = true;
      database_checks = true;
      app_flows = true;
      portal_flows = true;
      continue;
    }
    if (file.startsWith('supabase/tests/')) {
      database_checks = true;
      continue;
    }
    if (file.startsWith('apps/pdf/signer/')) {
      pdf_signer = true;
    }
    if (file.startsWith('apps/database-backup/')) {
      database_backup = true;
    }
    if (file === 'scripts/client-contract-fingerprint.mjs') {
      forceApiTests = true;
    }
    if (file === 'apps/app/e2e/api.spec.ts') {
      projects.add('api');
      forceApiTests = true;
    } else if (/^apps\/app\/playwright\.config\.[cm]?[jt]s$/.test(file)) {
      projects.add('api');
      projects.add('app');
    }
    if (file.startsWith('apps/app/e2e/')) {
      forceApiTests = true;
    }
    if (file === 'apps/api/scripts/e2e-server.ts') {
      app_flows = true;
      portal_flows = true;
      forceApiTests = true;
    }
    if (file.startsWith('apps/app/e2e/flows/') || file === 'apps/app/playwright.flows.config.ts') {
      app_flows = true;
    }
    if (
      file.startsWith('apps/portal/e2e/flows/') ||
      file === 'apps/portal/playwright.flows.config.ts'
    ) {
      portal_flows = true;
    }
    if (
      file === 'apps/api/scripts/register-templates.ts' ||
      file === 'apps/api/scripts/lib/register-templates.ts'
    ) {
      templates = true;
      app_flows = true;
      forceApiTests = true;
    }
    if (
      file === 'packages/document-engine/src/template-store.ts' ||
      file === 'packages/document-engine/package.json'
    ) {
      templates = true;
    }
    if (file.startsWith('packages/document-engine/templates/')) {
      templates = true;
      app_flows = true;
      convert_templates = true;
      forceAppTests = true;
    }
    if (
      file === 'packages/document-engine/src/annex.test.ts' ||
      file === 'packages/document-engine/src/templates/converted-words.test.ts' ||
      file === 'packages/document-engine/src/test/converter.ts'
    ) {
      convert_templates = true;
    }

    const wsDir = workspaceDirForFile(file, graph);
    if (!wsDir) continue;
    changedWorkspaces.add(wsDir);

    if (!isNonRuntimeFile(file)) {
      for (const app of collectRuntimeAppsForFile(file, wsDir, graph)) {
        projects.add(app);
      }
      if (wsDir === 'apps/api') {
        database_checks = true;
      }
      if (
        wsDir === 'packages/document-engine' ||
        wsDir === 'packages/contracts' ||
        wsDir === 'apps/pdf'
      ) {
        convert_templates = true;
      }
    }
  }

  if (projects.has('api') || projects.has('app')) app_flows = true;
  if (projects.has('api') || projects.has('portal')) portal_flows = true;
  if (projects.has('pdf')) convert_templates = true;

  const affectedTestDirs = collectTestDependents(changedWorkspaces, graph);
  let test_app = forceAppTests || affectedTestDirs.has('apps/app');
  let test_api = forceApiTests || forceAllSplitTests || affectedTestDirs.has('apps/api');
  const test_other_packages = new Set();
  for (const dir of affectedTestDirs) {
    const info = graph.byDir.get(dir);
    if (!info?.hasTest || SHARDED_TEST_PACKAGES.has(info.name)) continue;
    test_other_packages.add(info.name);
  }
  if (forceAllSplitTests) {
    for (const info of graph.byDir.values()) {
      if (!info.hasTest || SHARDED_TEST_PACKAGES.has(info.name)) continue;
      test_other_packages.add(info.name);
    }
  }
  if (forceMarketingTests) {
    test_other_packages.add('@ssm-usor/marketing');
  }

  return buildResult({
    projects,
    database_migrations,
    database_config,
    database_checks,
    templates,
    pdf_signer,
    database_backup,
    code,
    generators: code ? selectGenerators(normalizedFiles) : [],
    test_app,
    test_api,
    test_other_packages,
    app_flows,
    portal_flows,
    convert_templates,
    reasons: [],
  });
}
