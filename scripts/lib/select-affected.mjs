import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

import { diffLockfileImporters } from './lockfile-diff.mjs';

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
const HEAVY_TEST_PACKAGES = new Set([
  '@ssm-usor/app',
  '@ssm-usor/api',
  '@ssm-usor/document-engine',
]);

const GLOBAL_BUILD_FILES = new Set([
  'package.json',
  '.npmrc',
  '.nvmrc',
  'tsconfig.base.json',
  'turbo.json',
]);

const GLOBAL_DEPLOY_WORKFLOW_PREFIXES = [
  '.github/workflows/deploy-environment.yml',
  '.github/actions/deployment-message/',
  '.github/actions/setup-wrangler/',
];

const ALL_GENERATORS = ['api', 'routes', 'portal-i18n', 'citations', 'help-topics'];

function walkFiles(dir, predicate, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === 'dist-e2e' ||
      entry.name === '.astro' ||
      entry.name === '.wrangler' ||
      entry.name === '.turbo'
    ) {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, out);
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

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
        hasTypecheck: Boolean(pkg.scripts?.typecheck),
        runtimeDeps,
        devDeps,
        allDeps: [...new Set([...runtimeDeps, ...devDeps])],
      };
      byDir.set(dir, info);
      byName.set(info.name, info);
    }
  }

  return { byDir, byName };
}

function isMarkdownContentFile(file) {
  return (
    file.startsWith('apps/help/src/content/') || file.startsWith('apps/marketing/src/content/')
  );
}

export function isNonRuntimeFile(file) {
  if (/\.test\.[cm]?[jt]sx?$/.test(file) || /\.spec\.[cm]?[jt]sx?$/.test(file)) return true;
  if (/(?:^|\/)(?:__tests__|e2e|fixtures)\//.test(file)) return true;
  if (/(?:^|\/)src\/test\//.test(file)) return true;
  if (/(?:^|\/)(?:vitest|playwright(?:\.[^/]+)?)\.config\.[cm]?[jt]s$/.test(file)) return true;
  if (file.endsWith('.md') && !isMarkdownContentFile(file)) return true;
  if (file.startsWith('apps/api/scripts/')) return true;
  if (file.startsWith('apps/marketing/scripts/')) return true;
  if (file.startsWith('packages/contracts/scripts/')) return true;
  if (file.startsWith('packages/document-engine/tools/ooxml/')) return true;
  if (file.startsWith('packages/document-engine/tools/import/') && file.endsWith('.py')) {
    return true;
  }
  return false;
}

function isTestOnlyFile(file) {
  return (
    /\.test\.[cm]?[jt]sx?$/.test(file) ||
    /\.spec\.[cm]?[jt]sx?$/.test(file) ||
    /(?:^|\/)(?:__tests__|e2e|fixtures)\//.test(file) ||
    /(?:^|\/)src\/test\//.test(file) ||
    /(?:^|\/)(?:vitest|playwright(?:\.[^/]+)?)\.config\.[cm]?[jt]s$/.test(file)
  );
}

function resolveContractRelative(fromRel, specifier) {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return null;
  const baseDir = posix.dirname(fromRel);
  const raw = posix.normalize(posix.join(baseDir, specifier));
  if (raw.endsWith('.json') || raw.endsWith('.ts')) return raw;
  return `${raw}.ts`;
}

function buildContractsIndex(repoRoot) {
  const contractsSrcDir = join(repoRoot, 'packages/contracts/src');
  const pkgJsonPath = join(repoRoot, 'packages/contracts/package.json');
  const subpathMap = new Map();
  if (existsSync(pkgJsonPath)) {
    const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
    for (const [subpath, target] of Object.entries(pkg.exports ?? {})) {
      if (subpath === '.') continue;
      const cleanSub = subpath.replace(/^\.\//, '');
      const importPath = typeof target === 'string' ? target : target?.import;
      if (typeof importPath === 'string') {
        const srcPath = importPath
          .replace(/^\.\/dist\//, 'packages/contracts/src/')
          .replace(/\.js$/, '.ts');
        subpathMap.set(cleanSub, srcPath);
      }
    }
  }

  const allFiles = new Set();
  const directExports = new Map();
  const relativeImports = new Map();

  for (const full of walkFiles(
    contractsSrcDir,
    (p) => (p.endsWith('.ts') && !p.endsWith('.test.ts')) || p.endsWith('.json')
  )) {
    const rel = full.slice(repoRoot.length + 1).replaceAll('\\', '/');
    allFiles.add(rel);
    if (!rel.endsWith('.ts')) continue;

    const text = readFileSync(full, 'utf8');
    const deps = new Set();
    const isBarrelIndex = rel === 'packages/contracts/src/index.ts';
    const depPattern = isBarrelIndex
      ? /import\s+[^'"]*?\s+from\s+['"](\.[^'"]+)['"]/g
      : /(?:import|export)\s+[^'"]*?\s+from\s+['"](\.[^'"]+)['"]/g;
    for (const m of text.matchAll(depPattern)) {
      const target = resolveContractRelative(rel, m[1]);
      if (target) deps.add(target);
    }
    relativeImports.set(rel, deps);

    if (isBarrelIndex) {
      const indexSyms = new Set();
      for (const m of text.matchAll(
        /export\s+(?:async\s+)?(?:const|let|var|function|class|type|interface|enum)\s+([A-Za-z0-9_]+)/g
      )) {
        indexSyms.add(m[1]);
      }
      directExports.set(rel, indexSyms);
      continue;
    }

    const syms = new Set();
    for (const m of text.matchAll(
      /export\s+(?:async\s+)?(?:const|let|var|function|class|type|interface|enum)\s+([A-Za-z0-9_]+)/g
    )) {
      syms.add(m[1]);
    }
    for (const m of text.matchAll(/export\s+(?:type\s+)?\{([^}]+)\}/g)) {
      for (const part of m[1].split(',')) {
        const cleaned = part.replace(/\btype\b/g, '').trim();
        if (!cleaned) continue;
        const pieces = cleaned.split(/\s+as\s+/);
        const exported = (pieces[1] ?? pieces[0]).trim();
        if (exported) syms.add(exported);
      }
    }
    directExports.set(rel, syms);
  }

  const closureCache = new Map();
  const fileClosure = (file) => {
    if (closureCache.has(file)) return closureCache.get(file);
    const seen = new Set();
    const stack = [file];
    while (stack.length > 0) {
      const cur = stack.pop();
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const dep of relativeImports.get(cur) ?? []) {
        if (allFiles.has(dep) && !seen.has(dep)) stack.push(dep);
      }
    }
    closureCache.set(file, seen);
    return seen;
  };

  const symbolToFiles = new Map();
  for (const [file, syms] of directExports) {
    const closure = fileClosure(file);
    for (const sym of syms) {
      let set = symbolToFiles.get(sym);
      if (!set) {
        set = new Set();
        symbolToFiles.set(sym, set);
      }
      for (const f of closure) set.add(f);
    }
  }

  return { allFiles, subpathMap, symbolToFiles, fileClosure };
}

function scanContractImportsInFiles(files, contractsIndex) {
  const usedFiles = new Set();
  let allContracts = false;

  for (const full of files) {
    const text = readFileSync(full, 'utf8');
    if (!text.includes('@ssm-usor/contracts')) continue;

    // Namespace or side-effect imports cannot be narrowed to specific contract files.
    if (/import\s+\*\s+as\s+\w+\s+from\s+['"]@ssm-usor\/contracts['"]/.test(text)) {
      allContracts = true;
      continue;
    }

    for (const m of text.matchAll(
      /(?:import|export)\s+(?:type\s+)?\{([^}]+)\}\s+from\s+['"]@ssm-usor\/contracts(?:\/([^'"]+))?['"]/g
    )) {
      const subpath = m[2];
      if (subpath) {
        const entry = contractsIndex.subpathMap.get(subpath);
        if (!entry) {
          allContracts = true;
        } else {
          for (const f of contractsIndex.fileClosure(entry)) usedFiles.add(f);
        }
        continue;
      }
      for (const part of m[1].split(',')) {
        const cleaned = part.replace(/\btype\b/g, '').trim();
        if (!cleaned) continue;
        const importedName = cleaned.split(/\s+as\s+/)[0].trim();
        if (!importedName) continue;
        const resolved = contractsIndex.symbolToFiles.get(importedName);
        if (!resolved || resolved.size === 0) {
          allContracts = true;
        } else {
          for (const f of resolved) usedFiles.add(f);
        }
      }
    }

    for (const m of text.matchAll(
      /const\s+\{([^}]+)\}\s*=\s*await\s+import\(\s*['"]@ssm-usor\/contracts(?:\/([^'"]+))?['"]\s*\)/g
    )) {
      const subpath = m[2];
      if (subpath) {
        const entry = contractsIndex.subpathMap.get(subpath);
        if (!entry) {
          allContracts = true;
        } else {
          for (const f of contractsIndex.fileClosure(entry)) usedFiles.add(f);
        }
        continue;
      }
      for (const part of m[1].split(',')) {
        const importedName = part.split(':')[0].trim();
        if (!importedName) continue;
        const resolved = contractsIndex.symbolToFiles.get(importedName);
        if (!resolved || resolved.size === 0) {
          allContracts = true;
        } else {
          for (const f of resolved) usedFiles.add(f);
        }
      }
    }

    for (const m of text.matchAll(
      /await\s+import\(\s*['"]@ssm-usor\/contracts(?:\/([^'"]+))?['"]\s*\)/g
    )) {
      const preceding = text.slice(Math.max(0, m.index - 200), m.index);
      if (/const\s+\{[^}]*\}\s*=\s*$/.test(preceding)) continue;
      const subpath = m[1];
      if (subpath) {
        const entry = contractsIndex.subpathMap.get(subpath);
        if (!entry) {
          allContracts = true;
        } else {
          for (const f of contractsIndex.fileClosure(entry)) usedFiles.add(f);
        }
      } else {
        allContracts = true;
      }
    }
  }

  return { usedFiles, allContracts };
}

function runtimeSourceFilesForDir(repoRoot, dir) {
  const absDir = join(repoRoot, dir);
  const candidates = [];
  for (const sub of ['src', 'worker']) {
    walkFiles(
      join(absDir, sub),
      (p) => {
        if (!/\.(?:[cm]?[jt]sx?|astro)$/.test(p)) return false;
        const rel = p.slice(repoRoot.length + 1).replaceAll('\\', '/');
        return !isNonRuntimeFile(rel);
      },
      candidates
    );
  }
  return candidates;
}

const NARROW_PACKAGE_EDGES = {
  // consumerDir -> Map<depDir, (relPath) => boolean>
  'apps/app': new Map([
    [
      'packages/document-engine',
      (file) =>
        file === 'packages/document-engine/package.json' ||
        /^packages\/document-engine\/tsconfig.*\.json$/.test(file) ||
        file === 'packages/document-engine/src/token-diff.ts' ||
        file === 'packages/document-engine/src/signing.ts' ||
        file === 'packages/document-engine/tools/import/signing.ro.json',
    ],
  ]),
  'apps/admin': new Map([
    [
      'packages/document-engine',
      (file) =>
        file === 'packages/document-engine/package.json' ||
        /^packages\/document-engine\/tsconfig.*\.json$/.test(file) ||
        file === 'packages/document-engine/src/token-diff.ts',
    ],
  ]),
  'apps/api': new Map([
    [
      'packages/evacuation-plan',
      (file) =>
        file === 'packages/evacuation-plan/package.json' ||
        /^packages\/evacuation-plan\/tsconfig.*\.json$/.test(file) ||
        file === 'packages/evacuation-plan/src/schema.ts',
    ],
  ]),
  'apps/marketing': new Map([
    [
      'packages/evacuation-plan',
      (file) =>
        file.startsWith('packages/evacuation-plan/') &&
        !file.startsWith('packages/evacuation-plan/src/editor/'),
    ],
  ]),
};

function buildContractUsageByDir(repoRoot, graph) {
  const contractsIndex = buildContractsIndex(repoRoot);
  const directUsage = new Map();

  for (const [dir] of graph.byDir) {
    if (dir === 'packages/contracts') continue;
    const files = runtimeSourceFilesForDir(repoRoot, dir);
    directUsage.set(dir, scanContractImportsInFiles(files, contractsIndex));
  }

  const effectiveUsage = new Map();
  const compute = (dir, visiting = new Set()) => {
    if (effectiveUsage.has(dir)) return effectiveUsage.get(dir);
    if (visiting.has(dir)) return { usedFiles: new Set(), allContracts: false };
    visiting.add(dir);

    const own = directUsage.get(dir) ?? { usedFiles: new Set(), allContracts: false };
    const result = { usedFiles: new Set(own.usedFiles), allContracts: own.allContracts };
    const info = graph.byDir.get(dir);
    const narrow = NARROW_PACKAGE_EDGES[dir];

    for (const depName of info?.runtimeDeps ?? []) {
      const dep = graph.byName.get(depName);
      if (!dep || dep.dir === 'packages/contracts') continue;

      if (narrow?.has(dep.dir)) {
        const matcher = narrow.get(dep.dir);
        const narrowFiles = runtimeSourceFilesForDir(repoRoot, dep.dir).filter((full) =>
          matcher(full.slice(repoRoot.length + 1).replaceAll('\\', '/'))
        );
        const sub = scanContractImportsInFiles(narrowFiles, contractsIndex);
        if (sub.allContracts) result.allContracts = true;
        for (const f of sub.usedFiles) result.usedFiles.add(f);
        continue;
      }

      const depUsage = compute(dep.dir, visiting);
      if (depUsage.allContracts) result.allContracts = true;
      for (const f of depUsage.usedFiles) result.usedFiles.add(f);
    }

    visiting.delete(dir);
    effectiveUsage.set(dir, result);
    return result;
  };

  for (const [dir] of graph.byDir) {
    if (dir !== 'packages/contracts') compute(dir);
  }

  return { contractsIndex, usageByDir: effectiveUsage };
}

function parseClientContractFingerprints(text) {
  if (typeof text !== 'string') return null;
  const app = /\bapp:\s*['"]([^'"]+)['"]/.exec(text)?.[1] ?? null;
  const portal = /\bportal:\s*['"]([^'"]+)['"]/.exec(text)?.[1] ?? null;
  if (!app || !portal) return null;
  return { app, portal };
}

function packageOwnerOfFile(file, graph) {
  const parts = file.split('/');
  if (parts.length < 2) return null;
  const candidate = `${parts[0]}/${parts[1]}`;
  return graph.byDir.get(candidate) ?? null;
}

function narrowEdgeImportsPackage(repoRoot, depDir, matcher, upstreamPkgName) {
  const narrowFiles = runtimeSourceFilesForDir(repoRoot, depDir).filter((full) =>
    matcher(full.slice(repoRoot.length + 1).replaceAll('\\', '/'))
  );
  return narrowFiles.some((full) => readFileSync(full, 'utf8').includes(upstreamPkgName));
}

function collectRuntimeDependents(repoRoot, startDir, changedFile, graph, contractUsage) {
  const affected = new Set([startDir]);
  const queue = [startDir];

  while (queue.length > 0) {
    const curDir = queue.pop();
    const curPkg = graph.byDir.get(curDir);
    if (!curPkg) continue;

    for (const [candidateDir, candidatePkg] of graph.byDir) {
      if (affected.has(candidateDir)) continue;
      // Contracts may be listed under devDependencies (for example apps/marketing, which
      // bundles subpaths at Astro build time); usageByDir already restricts to runtime sources.
      const depends =
        curDir === 'packages/contracts'
          ? candidatePkg.allDeps.includes(curPkg.name)
          : candidatePkg.runtimeDeps.includes(curPkg.name);
      if (!depends) continue;

      if (curDir === 'packages/contracts' && changedFile) {
        if (changedFile === 'packages/contracts/src/client-contracts.gen.ts') {
          continue;
        }
        const usage = contractUsage.usageByDir.get(candidateDir);
        const isContractConfig =
          changedFile === 'packages/contracts/package.json' ||
          /^packages\/contracts\/tsconfig.*\.json$/.test(changedFile);
        const isDeletedContractFile =
          changedFile.startsWith('packages/contracts/src/') &&
          !contractUsage.contractsIndex.allFiles.has(changedFile);
        if (!isContractConfig && !isDeletedContractFile && usage && !usage.allContracts) {
          if (!usage.usedFiles.has(changedFile)) {
            continue;
          }
        }
      }

      const narrow = NARROW_PACKAGE_EDGES[candidateDir];
      if (narrow?.has(curDir)) {
        const matcher = narrow.get(curDir);
        if (changedFile && curDir === startDir) {
          if (!matcher(changedFile)) {
            continue;
          }
        } else if (curDir !== startDir) {
          const startPkg = graph.byDir.get(startDir);
          if (startPkg && !narrowEdgeImportsPackage(repoRoot, curDir, matcher, startPkg.name)) {
            continue;
          }
        }
      }

      affected.add(candidateDir);
      queue.push(candidateDir);
    }
  }

  return affected;
}

function collectAllGraphDependents(
  repoRoot,
  startDirs,
  graph,
  startDirForNarrow = null,
  changedFile = null
) {
  const affected = new Set(startDirs);
  const queue = [...startDirs];

  while (queue.length > 0) {
    const curDir = queue.pop();
    const curPkg = graph.byDir.get(curDir);
    if (!curPkg) continue;

    for (const [candidateDir, candidatePkg] of graph.byDir) {
      if (affected.has(candidateDir)) continue;
      if (!candidatePkg.allDeps.includes(curPkg.name)) continue;
      const narrow = NARROW_PACKAGE_EDGES[candidateDir];
      if (narrow?.has(curDir)) {
        const matcher = narrow.get(curDir);
        if (changedFile && curDir === startDirForNarrow) {
          if (!matcher(changedFile)) {
            continue;
          }
        } else if (startDirForNarrow && curDir !== startDirForNarrow) {
          const startPkg = graph.byDir.get(startDirForNarrow);
          if (startPkg && !narrowEdgeImportsPackage(repoRoot, curDir, matcher, startPkg.name)) {
            continue;
          }
        }
      }
      affected.add(candidateDir);
      queue.push(candidateDir);
    }
  }

  return affected;
}

function detectNeededGenerators(changedFiles, globalChanged) {
  if (globalChanged) return [...ALL_GENERATORS];
  const needed = new Set();

  for (const file of changedFiles) {
    if (
      file.startsWith('apps/api/src/') ||
      file === 'apps/api/scripts/generate-openapi.ts' ||
      file === 'apps/api/openapi.json' ||
      file.startsWith('apps/app/src/api/generated/') ||
      file.startsWith('apps/portal/src/api/generated/') ||
      file.startsWith('packages/contracts/') ||
      file.startsWith('packages/document-engine/') ||
      file.startsWith('packages/import/') ||
      file.startsWith('packages/discord/') ||
      file.startsWith('packages/legislation/') ||
      file === 'packages/evacuation-plan/src/schema.ts' ||
      file === 'orval.config.ts' ||
      file === 'scripts/generate-client-contracts.mjs' ||
      file === 'scripts/client-contract-fingerprint.mjs' ||
      file === 'scripts/check-generated.mjs'
    ) {
      needed.add('api');
    }
    if (
      file.startsWith('apps/app/src/routes/') ||
      file === 'apps/app/src/routeTree.gen.ts' ||
      file === 'apps/app/tsr.config.json' ||
      file.startsWith('apps/portal/src/routes/') ||
      file === 'apps/portal/src/routeTree.gen.ts' ||
      file === 'apps/portal/tsr.config.json' ||
      file.startsWith('apps/admin/src/routes/') ||
      file === 'apps/admin/src/routeTree.gen.ts' ||
      file === 'apps/admin/tsr.config.json' ||
      file === 'scripts/check-generated.mjs'
    ) {
      needed.add('routes');
    }
    if (file.startsWith('apps/portal/') || file === 'scripts/check-generated.mjs') {
      needed.add('portal-i18n');
    }
    if (file.startsWith('packages/document-engine/') || file === 'scripts/check-generated.mjs') {
      needed.add('citations');
    }
    if (
      file.startsWith('apps/help/src/content/docs/') ||
      file === 'apps/help/scripts/generate-topics.ts' ||
      file === 'packages/help-topics/src/topics.ts' ||
      file === 'scripts/check-generated.mjs'
    ) {
      needed.add('help-topics');
    }
  }

  return ALL_GENERATORS.filter((g) => needed.has(g));
}

function isCodeFile(file) {
  return (
    GLOBAL_BUILD_FILES.has(file) ||
    file === 'pnpm-lock.yaml' ||
    file === 'pnpm-workspace.yaml' ||
    file === 'orval.config.ts' ||
    file === 'lefthook.yml' ||
    file === '.prettierignore' ||
    file.startsWith('.prettierrc') ||
    file.startsWith('eslint.config.') ||
    file.startsWith('apps/') ||
    file.startsWith('packages/') ||
    file.startsWith('supabase/') ||
    file.startsWith('scripts/') ||
    file.startsWith('patches/') ||
    file.startsWith('.github/actions/') ||
    file.startsWith('.github/workflows/') ||
    file === '.github/filters.yml'
  );
}

export function selectAffected({
  repoRoot,
  changedFiles = [],
  everything = false,
  only = '',
  lockfileBefore = null,
  lockfileAfter = null,
  clientContractsBefore = null,
  clientContractsAfter = null,
  migrationDiff = '',
}) {
  const graph = loadWorkspaceGraph(repoRoot);
  const allPackages = [...graph.byDir.values()].sort((a, b) => a.name.localeCompare(b.name));

  if (only) {
    if (!DEPLOYABLE_APP_SET.has(only) && only !== 'database' && only !== 'templates') {
      throw new Error(`${only} is not an application this workflow deploys.`);
    }
    const projects = DEPLOYABLE_APP_SET.has(only) ? [only] : [];
    const targetPkg = DEPLOYABLE_APP_SET.has(only) ? graph.byDir.get(`apps/${only}`) : null;
    return buildResult({
      projects,
      databaseMigrations: only === 'database',
      databaseConfig: only === 'database',
      databaseChecks: only === 'database',
      templates: only === 'templates',
      code: true,
      pdfSigner: only === 'pdf',
      databaseBackup: false,
      appFlows: only === 'app' || only === 'api' || only === 'database',
      portalFlows: only === 'portal' || only === 'api' || only === 'database',
      convertTemplates: false,
      generators: [],
      typecheckAll: false,
      typecheckPackages: targetPkg?.hasTypecheck ? [targetPkg.name] : [],
      testPackages: targetPkg?.hasTest ? [targetPkg.name] : [],
      reasons: [`only=${only}`],
    });
  }

  if (everything) {
    return buildResult({
      projects: [...DEPLOYABLE_APPS],
      databaseMigrations: true,
      databaseConfig: true,
      databaseChecks: true,
      templates: true,
      code: true,
      pdfSigner: true,
      databaseBackup: true,
      appFlows: true,
      portalFlows: true,
      convertTemplates: true,
      generators: [...ALL_GENERATORS],
      typecheckAll: true,
      typecheckPackages: allPackages.filter((p) => p.hasTypecheck).map((p) => p.name),
      testPackages: allPackages.filter((p) => p.hasTest).map((p) => p.name),
      reasons: ['everything=true'],
    });
  }

  const contractUsage = buildContractUsageByDir(repoRoot, graph);
  const reasons = [];

  const deployDirs = new Set();
  const testDirs = new Set();
  const typecheckDirs = new Set();

  let globalBuildChanged = false;
  let globalDeployWorkflowChanged = false;
  let databaseMigrations = false;
  let databaseConfig = false;
  let databaseChecks = false;
  let templates = false;
  let code = false;
  let pdfSigner = false;
  let databaseBackup = false;
  let appFlowsDirect = false;
  let portalFlowsDirect = false;
  let convertTemplates = false;

  const hasLockfile = changedFiles.includes('pnpm-lock.yaml');
  let lockfileImporters = [];
  if (hasLockfile) {
    const diff = diffLockfileImporters(lockfileBefore, lockfileAfter);
    if (diff.global) {
      globalBuildChanged = true;
      reasons.push('pnpm-lock.yaml (global/root change)');
    } else {
      lockfileImporters = diff.importers;
      if (lockfileImporters.length > 0) {
        reasons.push(`pnpm-lock.yaml (${lockfileImporters.join(', ')})`);
      }
    }
  }

  for (const file of changedFiles) {
    if (isCodeFile(file)) code = true;

    if (GLOBAL_BUILD_FILES.has(file) || file.startsWith('patches/')) {
      globalBuildChanged = true;
      reasons.push(file);
      continue;
    }

    if (file === 'pnpm-workspace.yaml') {
      // Catalog and override edits land in pnpm-lock.yaml; a workspace edit without a lockfile
      // change may still alter workspace membership or build scripts.
      if (!hasLockfile) {
        globalBuildChanged = true;
        reasons.push('pnpm-workspace.yaml (without lockfile diff)');
      }
      continue;
    }

    if (
      GLOBAL_DEPLOY_WORKFLOW_PREFIXES.some((prefix) =>
        prefix.endsWith('/') ? file.startsWith(prefix) : file === prefix
      )
    ) {
      globalDeployWorkflowChanged = true;
      reasons.push(file);
      continue;
    }

    if (file === '.github/actions/validate/action.yml') {
      databaseChecks = true;
      reasons.push(file);
      continue;
    }

    if (file === '.github/workflows/pull-request.yml') {
      databaseBackup = true;
      reasons.push(file);
      continue;
    }

    if (file.startsWith('supabase/migrations/')) {
      databaseMigrations = true;
      databaseChecks = true;
      if (/(?:document_templates|register_built_in_template_version)/.test(migrationDiff)) {
        templates = true;
      }
      continue;
    }

    if (file === 'supabase/config.toml') {
      databaseConfig = true;
      databaseChecks = true;
      continue;
    }

    if (file.startsWith('supabase/tests/')) {
      databaseChecks = true;
      continue;
    }

    if (file === 'apps/api/src/database.types.ts') {
      databaseChecks = true;
      const radarPkg = graph.byName.get('@ssm-usor/radar');
      if (radarPkg) typecheckDirs.add(radarPkg.dir);
    }

    if (
      file.startsWith('packages/document-engine/templates/') ||
      file === 'apps/api/scripts/register-templates.ts' ||
      file === 'apps/api/scripts/lib/register-templates.ts' ||
      file === 'packages/document-engine/package.json' ||
      file === 'packages/document-engine/src/template-store.ts'
    ) {
      templates = true;
    }

    if (file.startsWith('apps/pdf/signer/')) {
      pdfSigner = true;
    }

    if (file.startsWith('apps/database-backup/')) {
      databaseBackup = true;
    }

    if (file.startsWith('apps/app/e2e/flows/') || file === 'apps/app/playwright.flows.config.ts') {
      appFlowsDirect = true;
    }

    if (
      file.startsWith('apps/portal/e2e/flows/') ||
      file === 'apps/portal/playwright.flows.config.ts'
    ) {
      portalFlowsDirect = true;
    }

    if (file === 'apps/api/scripts/e2e-server.ts') {
      appFlowsDirect = true;
      portalFlowsDirect = true;
    }

    if (file === 'apps/pdf/Dockerfile') {
      appFlowsDirect = true;
      convertTemplates = true;
    }

    if (file === 'packages/contracts/src/client-contracts.gen.ts') {
      const beforeFp = parseClientContractFingerprints(clientContractsBefore);
      const afterFp = parseClientContractFingerprints(clientContractsAfter);
      const appChanged = !beforeFp || !afterFp || beforeFp.app !== afterFp.app;
      const portalChanged = !beforeFp || !afterFp || beforeFp.portal !== afterFp.portal;

      deployDirs.add('apps/api');
      testDirs.add('packages/contracts');
      typecheckDirs.add('packages/contracts');
      testDirs.add('apps/api');
      typecheckDirs.add('apps/api');
      if (appChanged) {
        deployDirs.add('apps/app');
        testDirs.add('apps/app');
        typecheckDirs.add('apps/app');
      }
      if (portalChanged) {
        deployDirs.add('apps/portal');
        testDirs.add('apps/portal');
        typecheckDirs.add('apps/portal');
      }
      continue;
    }

    if (file === 'apps/api/openapi.json') {
      deployDirs.add('apps/api');
      testDirs.add('apps/api');
      typecheckDirs.add('apps/api');
      continue;
    }

    const owner = packageOwnerOfFile(file, graph);
    if (!owner) continue;

    if (owner.dir === 'packages/document-engine') {
      convertTemplates = true;
    }

    if (isTestOnlyFile(file)) {
      testDirs.add(owner.dir);
      typecheckDirs.add(owner.dir);
      continue;
    }

    if (isNonRuntimeFile(file)) {
      testDirs.add(owner.dir);
      typecheckDirs.add(owner.dir);
      continue;
    }

    const runtimeDependents = collectRuntimeDependents(
      repoRoot,
      owner.dir,
      file,
      graph,
      contractUsage
    );
    for (const dir of runtimeDependents) {
      deployDirs.add(dir);
      testDirs.add(dir);
      typecheckDirs.add(dir);
      if (dir === 'packages/document-engine') {
        convertTemplates = true;
      }
    }

    // devDependencies between workspace packages (for example apps/app tests importing
    // @ssm-usor/import) still need their tests and typecheck re-run, without redeploying.
    for (const dir of collectAllGraphDependents(
      repoRoot,
      [...runtimeDependents],
      graph,
      owner.dir,
      file
    )) {
      const pkg = graph.byDir.get(dir);
      if (!pkg) continue;
      if (owner.dir === 'packages/contracts') {
        const usage = contractUsage.usageByDir.get(dir);
        const isConfig =
          file === 'packages/contracts/package.json' ||
          /^packages\/contracts\/tsconfig.*\.json$/.test(file);
        if (
          !isConfig &&
          usage &&
          !usage.allContracts &&
          contractUsage.contractsIndex.allFiles.has(file) &&
          !usage.usedFiles.has(file) &&
          !runtimeDependents.has(dir)
        ) {
          continue;
        }
      }
      testDirs.add(dir);
      typecheckDirs.add(dir);
      if (dir === 'apps/app' && owner.dir === 'packages/import') {
        appFlowsDirect = true;
      }
    }
  }

  for (const importerDir of lockfileImporters) {
    const owner = graph.byDir.get(importerDir);
    if (!owner) continue;
    for (const dir of collectRuntimeDependents(repoRoot, owner.dir, null, graph, contractUsage)) {
      deployDirs.add(dir);
      testDirs.add(dir);
      typecheckDirs.add(dir);
      if (dir === 'packages/document-engine') convertTemplates = true;
    }
    for (const dir of collectAllGraphDependents(repoRoot, [owner.dir], graph, owner.dir, null)) {
      testDirs.add(dir);
      typecheckDirs.add(dir);
    }
  }

  if (globalBuildChanged) {
    for (const pkg of allPackages) {
      deployDirs.add(pkg.dir);
      testDirs.add(pkg.dir);
      typecheckDirs.add(pkg.dir);
    }
    convertTemplates = true;
  }

  if (globalDeployWorkflowChanged) {
    for (const app of DEPLOYABLE_APPS) {
      deployDirs.add(`apps/${app}`);
    }
    databaseMigrations = true;
    databaseConfig = true;
  }

  const projects = DEPLOYABLE_APPS.filter((app) => deployDirs.has(`apps/${app}`));
  const appFlows =
    appFlowsDirect ||
    deployDirs.has('apps/app') ||
    deployDirs.has('apps/api') ||
    databaseMigrations ||
    databaseConfig;
  const portalFlows =
    portalFlowsDirect ||
    deployDirs.has('apps/portal') ||
    deployDirs.has('apps/api') ||
    databaseMigrations ||
    databaseConfig;

  const typecheckPackages = [...typecheckDirs]
    .map((dir) => graph.byDir.get(dir))
    .filter((pkg) => pkg?.hasTypecheck)
    .map((pkg) => pkg.name)
    .sort();

  const testPackages = [...testDirs]
    .map((dir) => graph.byDir.get(dir))
    .filter((pkg) => pkg?.hasTest)
    .map((pkg) => pkg.name)
    .sort();

  const generators = detectNeededGenerators(changedFiles, globalBuildChanged);

  return buildResult({
    projects,
    databaseMigrations,
    databaseConfig,
    databaseChecks,
    templates,
    code,
    pdfSigner,
    databaseBackup,
    appFlows,
    portalFlows,
    convertTemplates,
    generators,
    typecheckAll: globalBuildChanged,
    typecheckPackages,
    testPackages,
    reasons,
  });
}

function buildResult({
  projects,
  databaseMigrations,
  databaseConfig,
  databaseChecks,
  templates,
  code,
  pdfSigner,
  databaseBackup,
  appFlows,
  portalFlows,
  convertTemplates,
  generators,
  typecheckAll,
  typecheckPackages,
  testPackages,
  reasons,
}) {
  const projectSet = new Set(projects);
  const testSet = new Set(testPackages);
  const testOtherPackages = testPackages.filter((name) => !HEAVY_TEST_PACKAGES.has(name));

  const apps = {};
  for (const app of DEPLOYABLE_APPS) {
    apps[app] = projectSet.has(app);
  }

  return {
    ...apps,
    projects,
    database_migrations: databaseMigrations,
    database_config: databaseConfig,
    database_checks: databaseChecks,
    templates,
    code,
    pdf_signer: pdfSigner,
    database_backup: databaseBackup,
    app_flows: appFlows,
    portal_flows: portalFlows,
    convert_templates: convertTemplates,
    generators,
    typecheck_all: typecheckAll,
    typecheck_packages: typecheckPackages,
    test_app: testSet.has('@ssm-usor/app'),
    test_api: testSet.has('@ssm-usor/api'),
    test_document_engine: testSet.has('@ssm-usor/document-engine'),
    test_other_packages: testOtherPackages,
    has_tests: testPackages.length > 0,
    reasons,
  };
}
