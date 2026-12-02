import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { discordWebhook } from '@ssm-usor/discord';
import { fetchActText, portalOptionsFromEnv, portalPauseMs } from '@ssm-usor/legislation-check';
import { z } from 'zod';

import { type LawSource, pickEntry, postExistsIn, postFile, readBacklog } from '../src/backlog';
import {
  bucharestDate,
  type ChainDeps,
  draftPost,
  readDraftFile,
  reviewExisting,
} from '../src/chain';
import { describeFinding } from '../src/checks';
import { gatewayModels } from '../src/gateway';
import { branchOf, createGitHub, gitAt } from '../src/github';
import { type ActReading, resolveSource } from '../src/law';
import { formatPost, postMarkdown } from '../src/post';
import {
  type ChainResult,
  discordMessage,
  isFlagged,
  pullRequestBody,
  pullRequestTitle,
  totalCost,
  verdictLine,
} from '../src/report';
import { flaggedClaims } from '../src/review';

// blog-draft.yml runs this weekly and by hand (ADR 047):
//   pnpm --filter @ssm-usor/blog draft [--slug <slug>] [--dry-run] [--no-pr] [--out <dir>]
//   pnpm --filter @ssm-usor/blog review <draft.md> --slug <slug> [--out <dir>]
// Both ask the models, which is paid. --no-pr writes the post into --out (a new temporary folder
// by default) and touches neither git nor GitHub; --dry-run does the same and also prints the pull
// request and the Discord message it would send.

const packageRoot = new URL('../', import.meta.url);
const repositoryRoot = new URL('../../', packageRoot);
const contentDir = new URL('apps/marketing/src/content/blog/', repositoryRoot);

const env = z
  .object({
    AI_GATEWAY_URL: z.url().optional(),
    AI_GATEWAY_TOKEN: z.string().min(1).optional(),
    LEGISLATION_RELAY_ORIGIN: z.string().optional(),
    LEGISLATION_RELAY_CLIENT_ID: z.string().optional(),
    LEGISLATION_RELAY_CLIENT_SECRET: z.string().optional(),
    GITHUB_REPOSITORY: z.string().default('PCRinus/ssm-usor'),
    GITHUB_TOKEN: z.string().min(1).optional(),
    LEGISLATION_APP_TOKEN: z.string().min(1).optional(),
    DISCORD_BLOG_WEBHOOK: z.string().optional(),
  })
  .parse(Object.fromEntries(Object.entries(process.env).filter(([, value]) => value?.trim())));

const log = (line: string) => console.log(line);

function prompts() {
  const read = (name: string) => readFileSync(new URL(`prompts/${name}.md`, packageRoot), 'utf8');
  return {
    factSheet: read('fact-sheet'),
    writer: read('writer'),
    reviewer: read('reviewer'),
    revision: read('revision'),
  };
}

// A law that cannot be read stops the run: nothing legal is written from a model's memory.
async function readLaw(sources: LawSource[]): Promise<ActReading[]> {
  const options = portalOptionsFromEnv(env);
  log(options.origin ? `Through the relay ${options.origin}.` : 'Straight from the portal.');
  const readings: ActReading[] = [];
  for (const [index, source] of sources.entries()) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, portalPauseMs));
    let fetched;
    try {
      fetched = await fetchActText(source.portalId, options);
    } catch (error) {
      throw new Error(
        `${source.act} could not be read, so nothing is drafted: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error }
      );
    }
    readings.push(resolveSource(source, fetched));
  }
  return readings;
}

function chainDeps(out: string): ChainDeps {
  if (!env.AI_GATEWAY_URL || !env.AI_GATEWAY_TOKEN) {
    throw new Error('Set AI_GATEWAY_URL and AI_GATEWAY_TOKEN.');
  }
  mkdirSync(out, { recursive: true });
  return {
    models: gatewayModels({ url: env.AI_GATEWAY_URL, token: env.AI_GATEWAY_TOKEN }),
    readLaw,
    prompts: prompts(),
    save: (name, content) => writeFileSync(join(out, name), content),
    log,
    today: () => bucharestDate(new Date()),
  };
}

function summarize(result: ChainResult) {
  log('');
  log(
    `${'law text'.padEnd(14)} ${'portal'.padEnd(18)} ${' '.repeat(26)} ${result.lawSeconds.toFixed(1).padStart(6)} s`
  );
  for (const step of result.steps) {
    log(
      `${step.step.padEnd(14)} ${step.model.padEnd(18)} ${String(step.usage.input).padStart(7)} in ${String(step.usage.output).padStart(7)} out ${step.seconds.toFixed(1).padStart(6)} s  $${step.cost.toFixed(4)}`
    );
  }
  log(`Total $${totalCost(result.steps).toFixed(4)}. ${verdictLine(result)}.`);
  for (const claim of flaggedClaims(result.review)) {
    log(
      `  ${claim.verdict}: „${claim.claim}” ${claim.article ? `(${claim.article})` : ''} ${claim.note}`
    );
  }
  for (const finding of result.findings) log(`  ${describeFinding(finding)}`);
}

const outDir = (given: string | undefined, slug: string) =>
  given
    ? resolve(process.env.INIT_CWD ?? process.cwd(), given)
    : mkdtempSync(join(tmpdir(), `blog-${slug}-`));

async function draft(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      slug: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      'no-pr': { type: 'boolean', default: false },
      out: { type: 'string' },
    },
  });
  const openPr = !values['dry-run'] && !values['no-pr'];
  const entries = readBacklog(new URL('backlog.yaml', packageRoot));
  const entry = pickEntry(entries, postExistsIn(contentDir), values.slug?.trim() || undefined);
  if (!entry) {
    log('Every backlog entry has its post; add topics to packages/blog/backlog.yaml.');
    return;
  }
  if (openPr && postExistsIn(contentDir)(entry.slug)) {
    throw new Error(`${entry.slug} already has a post; a draft would overwrite it.`);
  }
  log(`Drafting ${entry.slug}.`);
  const target = postFile(contentDir, entry.slug);
  const relativeTarget = `apps/marketing/src/content/blog/${entry.slug}.md`;
  const branch = branchOf(entry.slug);

  const github =
    env.GITHUB_TOKEN && env.LEGISLATION_APP_TOKEN
      ? createGitHub({
          repository: env.GITHUB_REPOSITORY,
          token: env.GITHUB_TOKEN,
          appToken: env.LEGISLATION_APP_TOKEN,
        })
      : null;
  const git = gitAt(repositoryRoot, env.LEGISLATION_APP_TOKEN);
  if (openPr) {
    if (!github) throw new Error('Set GITHUB_TOKEN and LEGISLATION_APP_TOKEN, or pass --no-pr.');
    git.assertClean(relativeTarget);
    const open = await github.openPullFor(branch);
    if (open) throw new Error(`${branch} already has an open pull request: ${open.url}`);
  }

  const out = outDir(values.out, entry.slug);
  log(`The run's files go to ${out}.`);
  const result = await draftPost(chainDeps(out), entry);
  const post = await formatPost(
    postMarkdown(entry, result.draft, result.readOn),
    fileURLToPath(target)
  );
  const body = pullRequestBody(result);
  writeFileSync(join(out, `${entry.slug}.md`), post);
  writeFileSync(join(out, 'pull-request.md'), `${body}\n`);
  writeFileSync(join(out, 'steps.json'), `${JSON.stringify(result.steps, null, 2)}\n`);
  summarize(result);

  const flagged = isFlagged(result);
  if (!openPr) {
    log(`\nThe post is ${join(out, `${entry.slug}.md`)}.`);
    if (values['dry-run']) {
      log(`\n--- ${pullRequestTitle(result)}${flagged ? ' (draft)' : ''}\n${body}`);
      log(
        `\n--- Discord\n${JSON.stringify(discordMessage(result, '<pull request>', flagged), null, 2)}`
      );
    }
    return;
  }

  const base = git.currentBranch();
  const expected = git.remoteHead(branch);
  mkdirSync(contentDir, { recursive: true });
  writeFileSync(target, post);
  try {
    git.commit(branch, relativeTarget, `feat(blog): draft „${result.draft.title}”`);
    git.push(branch, expected);
  } finally {
    git.switchTo(base);
  }
  const pull = await github!.openPull({
    title: pullRequestTitle(result),
    body,
    branch,
    base,
    draft: flagged,
  });
  log(`Opened ${pull.url}${pull.draft ? ' as a draft' : ''}.`);
  const discord = discordWebhook(env.DISCORD_BLOG_WEBHOOK, { what: 'The blog notice' });
  if (!discord.enabled) {
    log('DISCORD_BLOG_WEBHOOK is not set; no Discord message.');
  } else {
    await discord.send(discordMessage(result, pull.url, flagged));
  }
}

async function review(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { slug: { type: 'string' }, out: { type: 'string' } },
  });
  const file = positionals[0];
  if (!file || !values.slug)
    throw new Error('Usage: review <draft.md> --slug <slug> [--out <dir>]');
  const entry = pickEntry(
    readBacklog(new URL('backlog.yaml', packageRoot)),
    () => true,
    values.slug
  );
  const text = readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8');
  const out = outDir(values.out, entry!.slug);
  log(`The run's files go to ${out}.`);
  const result = await reviewExisting(chainDeps(out), entry!, readDraftFile(text));
  writeFileSync(join(out, 'review-report.md'), `${pullRequestBody(result)}\n`);
  summarize(result);
}

try {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'draft') await draft(args);
  else if (command === 'review') await review(args);
  else throw new Error('Usage: cli.ts draft|review …');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
