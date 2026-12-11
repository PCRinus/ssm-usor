import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { appendFileSync } from 'node:fs';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { discordWebhook } from '@ssm-usor/discord';

import {
  gitHub,
  isSha,
  lastBlogPublish,
  lastRelease,
  nonProdRan,
  nonProdRange,
  releaseRunning,
} from './lib/github';
import {
  announce,
  blogDirectory,
  chooseBaseline,
  decide,
  type Decision,
  describeDecision,
  fetchSitemapUrls,
  liveMessage,
  marketingPatterns,
  parseNameStatus,
  planPublish,
  planRelease,
  postSlug,
  type PostSource,
  submitIndexNow,
  waitMessage,
} from './lib/publish';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();

const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function isAncestor(ancestor: string, commit: string) {
  try {
    git('merge-base', '--is-ancestor', ancestor, commit);
    return true;
  } catch {
    return false;
  }
}

function hasCommit(commit: string) {
  try {
    git('cat-file', '-e', `${commit}^{commit}`);
    return true;
  } catch {
    return false;
  }
}

const diff = (from: string, to: string) =>
  parseNameStatus(git('diff', '--name-status', '--no-renames', '-z', from, to));

function output(name: string, value: string) {
  const file = process.env.GITHUB_OUTPUT;
  if (file) appendFileSync(file, `${name}=${value}\n`);
}

function summary(text: string) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${text}\n`);
}

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

function parseRunId(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const id = Number(raw);
  if (!Number.isSafeInteger(id)) throw new Error(`${raw} is not a run id.`);
  return id;
}

const postSource = (sha: string, baselineSha: string): PostSource => ({
  read: (path, at) => git('show', `${at === 'new' ? sha : baselineSha}:${path}`),
  posts: () =>
    git('ls-tree', '--name-only', '-z', sha, blogDirectory)
      .split('\0')
      .filter((path) => postSlug(path) !== null),
});

async function decideCommand(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      sha: { type: 'string' },
      'run-id': { type: 'string' },
      'require-non-prod': { type: 'boolean', default: false },
    },
  });
  const github = gitHub(required('GITHUB_TOKEN'), required('GITHUB_REPOSITORY'), {
    apiUrl: process.env.GITHUB_API_URL,
  });
  const runId = parseRunId(values['run-id']);

  let sha = values.sha;
  let previous: string | null = null;
  if (sha === undefined || runId !== undefined) {
    const range = await nonProdRange(github, runId);
    if (sha !== undefined && sha !== range.sha) {
      throw new Error(`Run ${runId} deployed ${range.sha} to non-prod, not ${sha}.`);
    }
    sha = range.sha;
    previous = range.previous;
  }
  if (!isSha(sha)) throw new Error(`${sha} is not a full commit hash.`);
  if (values['require-non-prod'] && !(await nonProdRan(github, sha))) {
    throw new Error(`No run of Deploy non-prod succeeded for ${sha}, so non-prod has not run it.`);
  }
  if (!hasCommit(sha) || !isAncestor(sha, 'HEAD')) {
    throw new Error(`${sha} is not on main.`);
  }

  const baseline = chooseBaseline(await lastRelease(github), await lastBlogPublish(github));
  if (!baseline) throw new Error('No production release has succeeded, so nothing is compared.');
  if (!hasCommit(baseline.sha)) {
    throw new Error(`${baseline.label}, ${baseline.sha}, is not in this repository's history.`);
  }
  const ahead = baseline.sha !== sha && isAncestor(baseline.sha, sha);

  const plan = planPublish({
    changes: ahead ? diff(baseline.sha, sha) : [],
    fresh: previous && isAncestor(previous, sha) ? diff(previous, sha) : null,
    patterns: marketingPatterns(git('show', `${sha}:.github/filters.yml`)),
    ahead,
    releaseRunning: await releaseRunning(github),
  });
  const decision = decide(plan, sha, baseline, postSource(sha, baseline.sha));

  const text = describeDecision(decision);
  console.log(text);
  summary(['### Blog publish', '', '```text', text, '```'].join('\n'));
  output('decision', decision.kind);
  output('sha', sha);
  output('plan', JSON.stringify(decision));
  const shouldAnnounce =
    decision.kind === 'wait'
      ? waitMessage(decision) !== null
      : decision.kind === 'deploy' && liveMessage(decision) !== null;
  output('announce', String(shouldAnnounce));
}

async function announceCommand() {
  const decision = JSON.parse(required('PLAN')) as Decision;
  await announce(decision, {
    webhook: discordWebhook(process.env.DISCORD_BLOG_WEBHOOK, { what: 'A blog notice' }),
  });
}

async function releaseCommand(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      sha: { type: 'string' },
      tag: { type: 'string' },
      'run-id': { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
    },
  });
  const sha = values.sha;
  if (!sha || !isSha(sha)) throw new Error(`${sha ?? '(missing)'} is not a full commit hash.`);
  if (!hasCommit(sha) || !isAncestor(sha, 'HEAD')) {
    throw new Error(`${sha} is not on main.`);
  }
  const runId = parseRunId(values['run-id']);
  const github = gitHub(required('GITHUB_TOKEN'), required('GITHUB_REPOSITORY'), {
    apiUrl: process.env.GITHUB_API_URL,
  });

  const baseline = chooseBaseline(
    await lastRelease(github, { excludeRunId: runId }),
    await lastBlogPublish(github)
  );
  if (!baseline) {
    const text = 'No earlier production deployment was found, so nothing is announced.';
    console.log(text);
    summary(['### Blog posts', '', '```text', text, '```'].join('\n'));
    return;
  }
  if (!hasCommit(baseline.sha)) {
    throw new Error(`${baseline.label}, ${baseline.sha}, is not in this repository's history.`);
  }

  const ahead = baseline.sha !== sha && isAncestor(baseline.sha, sha);
  const plan = planRelease({
    changes: ahead ? diff(baseline.sha, sha) : [],
    patterns: marketingPatterns(git('show', `${sha}:.github/filters.yml`)),
    ahead,
  });
  let siteUrls: string[] = [];
  if (plan.kind === 'deploy' && plan.siteChanged) {
    try {
      siteUrls = await fetchSitemapUrls();
    } catch (error) {
      console.log(`::warning::Could not read the live sitemap for IndexNow: ${reason(error)}`);
    }
  }
  const decision = decide(plan, sha, baseline, postSource(sha, baseline.sha), siteUrls);

  const text = describeDecision(decision, { release: values.tag || true });
  console.log(text);
  summary(['### Marketing release', '', '```text', text, '```'].join('\n'));

  if (values['dry-run'] || decision.kind !== 'deploy') return;
  await announce(decision, {
    webhook: discordWebhook(process.env.DISCORD_BLOG_WEBHOOK, { what: 'A blog notice' }),
  });
}

async function indexNowCommand(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      'dry-run': { type: 'boolean', default: false },
    },
  });
  const urls = await fetchSitemapUrls();
  if (urls.length === 0) {
    console.log('The live sitemap contains no addresses.');
    return;
  }
  if (values['dry-run']) {
    console.log(`Would send ${urls.length} addresses to IndexNow:\n${urls.join('\n')}`);
    return;
  }
  console.log(await submitIndexNow(urls));
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === 'decide') await decideCommand(rest);
  else if (command === 'announce') await announceCommand();
  else if (command === 'release') await releaseCommand(rest);
  else if (command === 'indexnow') await indexNowCommand(rest);
  else throw new Error('Run with decide, announce, release or indexnow.');
} catch (error) {
  console.log(`::error::${reason(error)}`);
  process.exitCode = 1;
}
