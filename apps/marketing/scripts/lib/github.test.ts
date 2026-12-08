import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  blogDeployWorkflow,
  type GitHub,
  gitHub,
  type Job,
  lastBlogPublish,
  lastRelease,
  nonProdRange,
  nonProdWorkflow,
  publishedCommit,
  publishTitle,
  releaseRunning,
  releaseTag,
  releaseWorkflow,
  type Run,
} from './github';

const workflowPath = (name: string) =>
  fileURLToPath(new URL(`../../../../.github/workflows/${name}`, import.meta.url));
const workflow = (name: string) => readFileSync(workflowPath(name), 'utf8');

const sha = (digit: string) => digit.repeat(40);

function fake(responses: Record<string, unknown>): GitHub & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    async get<T>(path: string) {
      asked.push(path);
      if (!(path in responses)) throw new Error(`GitHub answered 404 for ${path}.`);
      return responses[path] as T;
    },
  };
}

const run = (id: number, fields: Partial<Run> = {}): Run => ({
  id,
  head_sha: sha('f'),
  display_title: 'Deploy production',
  status: 'completed',
  conclusion: 'success',
  created_at: '2026-12-01T12:00:00Z',
  ...fields,
});

const job = (name: string, conclusion: string | null, completed_at: string | null = null): Job => ({
  name,
  conclusion,
  completed_at,
});

const releaseRuns =
  'actions/workflows/deploy-production.yml/runs?branch=main&status=success&per_page=1';
const publishRuns =
  'actions/workflows/blog-deploy.yml/runs?branch=main&status=completed&per_page=20';

describe('lastRelease', () => {
  it('reads the tag from the deployment job and when it deployed the marketing site', async () => {
    const github = fake({
      [releaseRuns]: { workflow_runs: [run(7)] },
      'actions/runs/7/jobs?per_page=100': {
        jobs: [
          job('Choose the release', 'success', '2026-12-01T11:00:00Z'),
          job('Production 2026.12.01.2 / Select affected applications', 'success'),
          job('Production 2026.12.01.2 / Deploy marketing site', 'success', '2026-12-01T11:30:00Z'),
        ],
      },
      'commits/refs/tags/2026.12.01.2': { sha: sha('a') },
    });
    await expect(lastRelease(github)).resolves.toEqual({
      kind: 'release',
      sha: sha('a'),
      at: '2026-12-01T11:30:00Z',
      label: 'release 2026.12.01.2',
    });
  });

  it("takes the run's start when the release left the marketing site as it was", async () => {
    const github = fake({
      [releaseRuns]: { workflow_runs: [run(7)] },
      'actions/runs/7/jobs?per_page=100': {
        jobs: [job('Production 2026.12.01 / Deploy marketing site', null)],
      },
      'commits/refs/tags/2026.12.01': { sha: sha('a') },
    });
    await expect(lastRelease(github)).resolves.toMatchObject({ at: '2026-12-01T12:00:00Z' });
  });

  it('fails when the run names no tag, rather than guess', async () => {
    const github = fake({
      [releaseRuns]: { workflow_runs: [run(7)] },
      'actions/runs/7/jobs?per_page=100': { jobs: [job('Choose the release', 'success')] },
    });
    await expect(lastRelease(github)).rejects.toThrow(/names no release tag/);
  });

  it('answers null before any release', async () => {
    await expect(lastRelease(fake({ [releaseRuns]: { workflow_runs: [] } }))).resolves.toBeNull();
  });

  it('skips the excluded run when looking up the release before the current one', async () => {
    const paged =
      'actions/workflows/deploy-production.yml/runs?branch=main&status=success&per_page=5';
    const github = fake({
      [paged]: { workflow_runs: [run(9), run(7)] },
      'actions/runs/7/jobs?per_page=100': {
        jobs: [
          job('Production 2026.12.01 / Deploy marketing site', 'success', '2026-12-01T11:30:00Z'),
        ],
      },
      'commits/refs/tags/2026.12.01': { sha: sha('a') },
    });
    await expect(lastRelease(github, { excludeRunId: 9 })).resolves.toEqual({
      kind: 'release',
      sha: sha('a'),
      at: '2026-12-01T11:30:00Z',
      label: 'release 2026.12.01',
    });
  });
});

describe('lastBlogPublish', () => {
  it('passes over runs that deployed nothing, or whose deployment failed', async () => {
    const github = fake({
      [publishRuns]: {
        workflow_runs: [
          run(30, { display_title: publishTitle(sha('3')) }),
          run(20, { display_title: publishTitle(sha('2')) }),
          run(15, { display_title: 'Something else' }),
          run(10, { display_title: publishTitle(sha('1')) }),
        ],
      },
      'actions/runs/30/jobs?per_page=100': {
        jobs: [job('Check the posts again', 'success'), job('Production blog', 'skipped')],
      },
      'actions/runs/20/jobs?per_page=100': {
        jobs: [job('Production blog / Deploy marketing site', 'failure', '2026-12-02T09:00:00Z')],
      },
      'actions/runs/10/jobs?per_page=100': {
        jobs: [job('Production blog / Deploy marketing site', 'success', '2026-12-02T08:00:00Z')],
      },
    });
    await expect(lastBlogPublish(github)).resolves.toEqual({
      kind: 'blog',
      sha: sha('1'),
      at: '2026-12-02T08:00:00Z',
      label: 'blog publish 1111111',
    });
  });

  it('answers null when no publish deployed', async () => {
    await expect(
      lastBlogPublish(fake({ [publishRuns]: { workflow_runs: [] } }))
    ).resolves.toBeNull();
  });
});

describe('names', () => {
  it('reads release tags from job names', () => {
    expect(releaseTag([job('Production 2026.11.23 / Deploy API', 'success')])).toBe('2026.11.23');
    expect(releaseTag([job('Production  / Deploy API', 'success')])).toBeNull();
  });

  it('reads the commit from a publish run title', () => {
    expect(publishedCommit(publishTitle(sha('a')))).toBe(sha('a'));
    expect(publishedCommit('Deploy blog posts ')).toBeNull();
    expect(publishedCommit('Deploy blog posts abc1234')).toBeNull();
  });
});

describe('the workflows', () => {
  it('exist under the names the lookups ask for', () => {
    for (const name of [releaseWorkflow, blogDeployWorkflow, nonProdWorkflow]) {
      expect(existsSync(workflowPath(name)), name).toBe(true);
    }
  });

  it('name their runs and jobs as the lookups read them', () => {
    expect(workflow(blogDeployWorkflow)).toMatch(
      /^run-name: Deploy blog posts \$\{\{ inputs\.sha \}\}$/m
    );
    expect(publishedCommit(publishTitle(sha('a')))).toBe(sha('a'));
    expect(workflow('deploy-environment.yml')).toMatch(
      /^ {2}deploy-marketing:\n {4}name: Deploy marketing site$/m
    );
    expect(workflow('deploy-environment.yml')).toMatch(
      /^ {6}marketing-deployed:\n {8}description: .+\n {8}value: \$\{\{ jobs\.deploy-marketing\.outputs\.deployed \}\}$/m
    );
    expect(workflow(releaseWorkflow)).toMatch(
      /^ {2}production:\n {4}name: Production \$\{\{ needs\.check\.outputs\.tag \}\}$/m
    );
    expect(workflow(releaseWorkflow)).toContain(
      "needs.production.outputs.marketing-deployed == 'true'"
    );
    expect(workflow(releaseWorkflow)).toContain('scripts/blog-publish.ts release');
    expect(workflow('blog-publish.yml')).toContain(`gh workflow run ${blogDeployWorkflow}`);
  });
});

describe('releaseRunning', () => {
  it('counts a release waiting for approval as running', async () => {
    const path = 'actions/workflows/deploy-production.yml/runs?branch=main&per_page=10';
    await expect(
      releaseRunning(fake({ [path]: { workflow_runs: [run(9, { status: 'waiting' }), run(8)] } }))
    ).resolves.toBe(true);
    await expect(releaseRunning(fake({ [path]: { workflow_runs: [run(8)] } }))).resolves.toBe(
      false
    );
  });
});

describe('nonProdRange', () => {
  const path = 'actions/workflows/deploy-non-prod.yml/runs?branch=main&status=success&per_page=30';
  const github = fake({
    [path]: {
      workflow_runs: [
        run(50, { head_sha: sha('5') }),
        run(40, { head_sha: sha('4') }),
        run(30, { head_sha: sha('3') }),
      ],
    },
  });

  it('pairs the run with the successful run before it', async () => {
    await expect(nonProdRange(github, 40)).resolves.toEqual({ sha: sha('4'), previous: sha('3') });
    await expect(nonProdRange(github, 30)).resolves.toEqual({ sha: sha('3'), previous: null });
  });

  it('takes the latest successful run without an id', async () => {
    await expect(nonProdRange(github)).resolves.toEqual({ sha: sha('5'), previous: sha('4') });
  });

  it('fails for a run it cannot find', async () => {
    await expect(nonProdRange(github, 99)).rejects.toThrow(/not among/);
  });
});

describe('gitHub', () => {
  it('fails on an answer that is not OK', async () => {
    const github = gitHub('token', 'PCRinus/ssm-usor', {
      fetcher: async () => new Response('{}', { status: 403 }),
    });
    await expect(github.get('actions/runs/1')).rejects.toThrow(/403/);
  });
});
