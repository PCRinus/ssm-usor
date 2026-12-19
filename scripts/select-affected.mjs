import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { appendFileSync } from 'node:fs';
import process from 'node:process';

import { DEPLOYABLE_APPS, selectAffected } from './lib/select-affected.mjs';

function parseArgs(argv) {
  const args = {
    base: '',
    head: 'HEAD',
    everything: false,
    only: '',
    githubOutput: process.env.GITHUB_OUTPUT ?? '',
    summary: process.env.GITHUB_STEP_SUMMARY ?? '',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--base') args.base = argv[++i] ?? '';
    else if (flag === '--head') args.head = argv[++i] ?? 'HEAD';
    else if (flag === '--everything') args.everything = true;
    else if (flag === '--only') args.only = argv[++i] ?? '';
    else if (flag === '--github-output') args.githubOutput = argv[++i] ?? '';
    else if (flag === '--summary') args.summary = argv[++i] ?? '';
    else throw new Error(`Unknown argument: ${flag}`);
  }
  return args;
}

function git(args, { allowFailure = false } = {}) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    if (allowFailure) return null;
    throw error;
  }
}

function gitShow(ref, path) {
  return git(['show', `${ref}:${path}`], { allowFailure: true });
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const repoRoot = process.cwd();

  let changedFiles = [];
  let lockfileBefore = null;
  let lockfileAfter = null;
  let clientContractsBefore = null;
  let clientContractsAfter = null;
  let migrationDiff = '';

  const everything = args.everything || (!args.only && !args.base);

  if (!everything && !args.only) {
    const diffOut = git(['diff', '--name-only', '-z', `${args.base}..${args.head}`]);
    changedFiles = diffOut.split('\0').filter(Boolean);

    if (changedFiles.includes('pnpm-lock.yaml')) {
      lockfileBefore = gitShow(args.base, 'pnpm-lock.yaml');
      lockfileAfter = gitShow(args.head, 'pnpm-lock.yaml');
    }
    if (changedFiles.includes('packages/contracts/src/client-contracts.gen.ts')) {
      clientContractsBefore = gitShow(args.base, 'packages/contracts/src/client-contracts.gen.ts');
      clientContractsAfter = gitShow(args.head, 'packages/contracts/src/client-contracts.gen.ts');
    }
    if (changedFiles.some((f) => f.startsWith('supabase/migrations/'))) {
      migrationDiff =
        git(['diff', `${args.base}..${args.head}`, '--', 'supabase/migrations/'], {
          allowFailure: true,
        }) ?? '';
    }
  }

  const result = selectAffected({
    repoRoot,
    changedFiles,
    everything,
    only: args.only,
    lockfileBefore,
    lockfileAfter,
    clientContractsBefore,
    clientContractsAfter,
    migrationDiff,
  });

  const outputLines = [];
  for (const app of DEPLOYABLE_APPS) {
    outputLines.push(`${app}=${result[app]}`);
  }
  outputLines.push(`projects=${JSON.stringify(result.projects)}`);
  outputLines.push(`database_migrations=${result.database_migrations}`);
  outputLines.push(`database_config=${result.database_config}`);
  outputLines.push(`database_checks=${result.database_checks}`);
  outputLines.push(`templates=${result.templates}`);
  outputLines.push(`code=${result.code}`);
  outputLines.push(`pdf_signer=${result.pdf_signer}`);
  outputLines.push(`database_backup=${result.database_backup}`);
  outputLines.push(`app_flows=${result.app_flows}`);
  outputLines.push(`portal_flows=${result.portal_flows}`);
  outputLines.push(`convert_templates=${result.convert_templates}`);
  outputLines.push(`generators=${result.generators.join(',')}`);
  outputLines.push(`typecheck_all=${result.typecheck_all}`);
  outputLines.push(`typecheck_packages=${JSON.stringify(result.typecheck_packages)}`);
  outputLines.push(`test_app=${result.test_app}`);
  outputLines.push(`test_api=${result.test_api}`);
  outputLines.push(`test_document_engine=${result.test_document_engine}`);
  outputLines.push(`test_other_packages=${JSON.stringify(result.test_other_packages)}`);
  outputLines.push(`has_tests=${result.has_tests}`);

  console.log(
    `Selected ${result.projects.length} deployable app(s): ${result.projects.join(', ') || '(none)'}`
  );
  console.log(
    `Checks: code=${result.code} db_checks=${result.database_checks} db_migrations=${result.database_migrations} db_config=${result.database_config} templates=${result.templates} generators=[${result.generators.join(',')}]`
  );
  console.log(
    `Tests: app=${result.test_app} api=${result.test_api} document-engine=${result.test_document_engine} other=[${result.test_other_packages.join(', ')}]`
  );
  console.log(
    `Flows: app=${result.app_flows} portal=${result.portal_flows} convert-templates=${result.convert_templates} pdf-signer=${result.pdf_signer} db-backup=${result.database_backup}`
  );
  if (result.reasons.length > 0) {
    console.log(`Global/special triggers: ${result.reasons.join('; ')}`);
  }

  if (args.githubOutput) {
    appendFileSync(args.githubOutput, `${outputLines.join('\n')}\n`);
  }

  if (args.summary) {
    const summaryLines = [
      '### Affected scope',
      '',
      `- **Deployable apps (${result.projects.length})**: ${result.projects.length > 0 ? result.projects.map((p) => `\`${p}\``).join(', ') : 'none'}`,
      `- **Database**: migrations=\`${result.database_migrations}\`, config=\`${result.database_config}\`, checks=\`${result.database_checks}\`, templates=\`${result.templates}\``,
      `- **Tests**: app=\`${result.test_app}\`, api=\`${result.test_api}\`, document-engine=\`${result.test_document_engine}\`, other=${result.test_other_packages.length > 0 ? result.test_other_packages.map((p) => `\`${p}\``).join(', ') : 'none'}`,
      `- **Flows**: app=\`${result.app_flows}\`, portal=\`${result.portal_flows}\`, convert-templates=\`${result.convert_templates}\``,
      `- **Generators**: ${result.generators.length > 0 ? result.generators.map((g) => `\`${g}\``).join(', ') : 'none'}`,
      '',
    ];
    appendFileSync(args.summary, `${summaryLines.join('\n')}\n`);
  }
}

main();
