import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

import { DEPLOYABLE_APPS, selectAffected } from './lib/select-affected.mjs';

function parseArgs(argv) {
  const args = {
    base: '',
    head: 'HEAD',
    everything: false,
    only: '',
    mode: 'deploy',
    repoRoot: process.cwd(),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--base') args.base = argv[++i] ?? '';
    else if (arg === '--head') args.head = argv[++i] ?? 'HEAD';
    else if (arg === '--everything') args.everything = true;
    else if (arg === '--only') args.only = argv[++i] ?? '';
    else if (arg === '--mode') args.mode = argv[++i] ?? 'deploy';
    else if (arg === '--repo-root') args.repoRoot = resolve(argv[++i] ?? process.cwd());
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
}

function git(repoRoot, gitArgs) {
  return execFileSync('git', gitArgs, {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
}

function writeOutputs(result) {
  const outPath = process.env.GITHUB_OUTPUT;
  const lines = [
    `projects=${JSON.stringify(result.projects)}`,
    `has_deployable=${result.has_deployable}`,
    ...DEPLOYABLE_APPS.map((app) => `${app}=${result[app]}`),
    `database_migrations=${result.database_migrations}`,
    `database_config=${result.database_config}`,
    `database_checks=${result.database_checks}`,
    `templates=${result.templates}`,
    `pdf_signer=${result.pdf_signer}`,
    `database_backup=${result.database_backup}`,
    `code=${result.code}`,
    `generators=${result.generators.join(',')}`,
    `test_app=${result.test_app}`,
    `test_api=${result.test_api}`,
    `test_other_packages=${JSON.stringify(result.test_other_packages)}`,
    `app_flows=${result.app_flows}`,
    `portal_flows=${result.portal_flows}`,
    `convert_templates=${result.convert_templates}`,
  ];
  if (outPath) {
    appendFileSync(outPath, `${lines.join('\n')}\n`);
  }
}

function writeSummary(result, changedCount, args) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  const summaryLines = [
    `Selected ${result.projects.length} deployable app(s): ${result.projects.join(', ') || 'none'}`,
    `Checks: code=${result.code} db_checks=${result.database_checks} db_migrations=${result.database_migrations} db_config=${result.database_config} templates=${result.templates} generators=[${result.generators.join(',')}]`,
    `Tests: app=${result.test_app} api=${result.test_api} other=[${result.test_other_packages.join(', ')}]`,
    `Flows: app=${result.app_flows} portal=${result.portal_flows} convert-templates=${result.convert_templates} pdf-signer=${result.pdf_signer} db-backup=${result.database_backup}`,
  ];
  if (result.reasons.length > 0) {
    summaryLines.push(`Global/special triggers: ${result.reasons.join('; ')}`);
  }
  console.log(summaryLines.join('\n'));
  if (!summaryPath) return;

  const md = [
    '### Affected selection',
    `- **Range:** \`${args.only ? `only=${args.only}` : args.everything || !args.base ? 'everything' : `${args.base}..${args.head}`}\` (${changedCount} changed file${changedCount === 1 ? '' : 's'})`,
    `- **Deployable apps:** ${result.projects.length ? result.projects.map((p) => `\`${p}\``).join(', ') : '_none_'}`,
    `- **Database / templates:** migrations=\`${result.database_migrations}\`, config=\`${result.database_config}\`, checks=\`${result.database_checks}\`, templates=\`${result.templates}\``,
    `- **Generators:** ${result.generators.length ? result.generators.map((g) => `\`${g}\``).join(', ') : '_none_'}`,
    `- **Tests:** app=\`${result.test_app}\`, api=\`${result.test_api}\`, other=${result.test_other_packages.length ? result.test_other_packages.map((p) => `\`${p}\``).join(', ') : '_none_'}`,
    `- **PR flows:** app=\`${result.app_flows}\`, portal=\`${result.portal_flows}\`, convert-templates=\`${result.convert_templates}\``,
    ...(result.reasons.length > 0
      ? [`- **Triggers:** ${result.reasons.map((r) => `\`${r}\``).join(', ')}`]
      : []),
    '',
  ].join('\n');
  appendFileSync(summaryPath, md);
}

const args = parseArgs(process.argv.slice(2));
const everything = args.everything || (!args.only && !args.base);

let changedFiles = [];
if (!everything && !args.only) {
  const raw = git(args.repoRoot, [
    'diff',
    '--no-renames',
    '--name-only',
    `${args.base}..${args.head}`,
  ]);
  changedFiles = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

const readMigrationDiff = (file) => {
  if (!args.base) return null;
  try {
    return git(args.repoRoot, ['diff', '--no-renames', `${args.base}..${args.head}`, '--', file]);
  } catch {
    return null;
  }
};

const result = selectAffected({
  repoRoot: args.repoRoot,
  changedFiles,
  everything,
  only: args.only,
  mode: args.mode,
  readMigrationDiff,
});

writeOutputs(result);
writeSummary(result, changedFiles.length, args);
