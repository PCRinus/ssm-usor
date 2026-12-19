import { spawn } from 'node:child_process';
import console from 'node:console';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const generators = {
  api: {
    paths: [
      'apps/api/openapi.json',
      'apps/app/src/api/generated',
      'apps/portal/src/api/generated',
      'packages/contracts/src/client-contracts.gen.ts',
    ],
    commands: [['pnpm', ['generate:api']]],
  },
  routes: {
    paths: [
      'apps/app/src/routeTree.gen.ts',
      'apps/portal/src/routeTree.gen.ts',
      'apps/admin/src/routeTree.gen.ts',
    ],
    commands: [['pnpm', ['generate:routes']]],
  },
  'portal-i18n': {
    paths: ['apps/portal/src/locales'],
    commands: [
      ['pnpm', ['--filter', '@ssm-usor/portal', 'i18n:extract']],
      ['pnpm', ['--filter', '@ssm-usor/portal', 'i18n:compile']],
    ],
  },
  citations: {
    paths: ['packages/document-engine/templates/citations.json'],
    commands: [['pnpm', ['--filter', '@ssm-usor/document-engine', 'citations']]],
  },
  'help-topics': {
    paths: ['packages/help-topics/src/topics.ts'],
    commands: [['pnpm', ['generate:help-topics']]],
  },
};

function parseSelection(argv) {
  const onlyArg = argv.find((arg) => arg.startsWith('--only='));
  if (!onlyArg) return Object.keys(generators);
  const raw = onlyArg.slice('--only='.length).trim();
  if (!raw || raw === 'all') return Object.keys(generators);
  const names = raw
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  for (const name of names) {
    if (!(name in generators)) {
      throw new Error(
        `Unknown generator "${name}". Expected one of: ${Object.keys(generators).join(', ')}`
      );
    }
  }
  return names;
}

function snapshot(paths) {
  const files = new Map();
  function visit(path) {
    if (!existsSync(path)) return;
    if (/\.(json|ts|po)$/.test(path)) {
      files.set(path, createHash('sha256').update(readFileSync(path)).digest('hex'));
      return;
    }
    for (const entry of readdirSync(path).sort()) visit(join(path, entry));
  }
  paths.forEach(visit);
  return files;
}

function runCommand(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}`));
    });
  });
}

async function runGenerator(name) {
  for (const [cmd, args] of generators[name].commands) {
    await runCommand(cmd, args);
  }
}

const selected = parseSelection(process.argv.slice(2));
const watchedPaths = selected.flatMap((name) => generators[name].paths);
const before = snapshot(watchedPaths);

// lingui extract scans apps/portal/src/** including routeTree.gen.ts, so wait for routes first.
const deferPortalI18n = selected.includes('routes') && selected.includes('portal-i18n');
const firstWave = deferPortalI18n ? selected.filter((name) => name !== 'portal-i18n') : selected;
await Promise.all(firstWave.map(runGenerator));
if (deferPortalI18n) {
  await runGenerator('portal-i18n');
}

const after = snapshot(watchedPaths);
const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
  (path) => before.get(path) !== after.get(path)
);
if (changed.length) {
  console.error(
    `Generated files were stale:\n${changed.join('\n')}\nReview and commit the regenerated files.`
  );
  process.exitCode = 1;
}
