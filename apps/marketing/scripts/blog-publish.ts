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
  blogDirectory,
  chooseBaseline,
  decide,
  type Decision,
  describeDecision,
  liveMessage,
  marketingPatterns,
  parseNameStatus,
  planPublish,
  postSlug,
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
  const runId = values['run-id'] ? Number(values['run-id']) : undefined;
  if (runId !== undefined && !Number.isSafeInteger(runId)) {
    throw new Error(`${values['run-id']} is not a run id.`);
  }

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
  const decision = decide(plan, sha, baseline, {
    read: (path, at) => git('show', `${at === 'new' ? sha : baseline.sha}:${path}`),
    posts: () =>
      git('ls-tree', '--name-only', '-z', sha, blogDirectory)
        .split('\0')
        .filter((path) => postSlug(path) !== null),
  });

  const text = describeDecision(decision);
  console.log(text);
  summary(['### Blog publish', '', '```text', text, '```'].join('\n'));
  output('decision', decision.kind);
  output('sha', sha);
  output('plan', JSON.stringify(decision));
  const announce =
    decision.kind === 'wait'
      ? waitMessage(decision) !== null
      : decision.kind === 'deploy' && liveMessage(decision) !== null;
  output('announce', String(announce));
}

async function announceCommand() {
  const decision = JSON.parse(required('PLAN')) as Decision;

  if (decision.kind === 'deploy' && decision.urls.length > 0) {
    try {
      console.log(await submitIndexNow(decision.urls));
    } catch (error) {
      console.log(`::warning::The post addresses were not sent to IndexNow: ${reason(error)}`);
    }
  }

  const message =
    decision.kind === 'deploy'
      ? liveMessage(decision)
      : decision.kind === 'wait'
        ? waitMessage(decision)
        : null;
  if (!message) return;
  const webhook = discordWebhook(process.env.DISCORD_BLOG_WEBHOOK, { what: 'A blog notice' });
  if (!webhook.enabled) {
    console.log('DISCORD_BLOG_WEBHOOK is not set, so nothing is posted to Discord:');
    console.log(message.content);
    return;
  }
  if (!(await webhook.send(message))) {
    console.log('::warning::The blog notice was not posted to Discord; see the log above.');
  }
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === 'decide') await decideCommand(rest);
  else if (command === 'announce') await announceCommand();
  else throw new Error('Run with decide or announce.');
} catch (error) {
  console.log(`::error::${reason(error)}`);
  process.exitCode = 1;
}
