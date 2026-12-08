import type { Deployment } from './publish';

export const releaseWorkflow = 'deploy-production.yml';
export const blogDeployWorkflow = 'blog-deploy.yml';
export const nonProdWorkflow = 'deploy-non-prod.yml';

const marketingJob = 'Deploy marketing site';

export interface Run {
  id: number;
  head_sha: string;
  display_title: string;
  status: string;
  conclusion: string | null;
  created_at: string;
}

export interface Job {
  name: string;
  conclusion: string | null;
  completed_at: string | null;
}

export interface GitHub {
  get<T>(path: string): Promise<T>;
}

export function gitHub(
  token: string,
  repository: string,
  {
    apiUrl = 'https://api.github.com',
    fetcher = (input: string, init?: RequestInit) => fetch(input, init),
  }: { apiUrl?: string; fetcher?: (input: string, init?: RequestInit) => Promise<Response> } = {}
): GitHub {
  return {
    async get<T>(path: string) {
      const response = await fetcher(`${apiUrl}/repos/${repository}/${path}`, {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'ssm-usor-blog-publish',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) {
        throw new Error(`GitHub answered ${response.status} for ${path}.`);
      }
      return (await response.json()) as T;
    },
  };
}

const sha = /^[0-9a-f]{40}$/;

export const isSha = (value: string) => sha.test(value);

// The release workflow names its deployment job after the tag, which is how a run says what it
// deployed: a run's head is main as it was when the run started, not the release.
export function releaseTag(jobs: Job[]): string | null {
  for (const job of jobs) {
    const match = /^Production ([0-9]{4}\.[0-9]{2}\.[0-9]{2}(?:\.[0-9]+)?) \//.exec(job.name);
    if (match) return match[1]!;
  }
  return null;
}

export const publishTitle = (commit: string) => `Deploy blog posts ${commit}`;

export function publishedCommit(title: string): string | null {
  const match = /^Deploy blog posts ([0-9a-f]{40})$/.exec(title);
  return match ? match[1]! : null;
}

const marketingDeployed = (jobs: Job[]) =>
  jobs.find(
    (job) =>
      (job.name === marketingJob || job.name.endsWith(` / ${marketingJob}`)) &&
      job.conclusion === 'success' &&
      job.completed_at
  );

const runs = (github: GitHub, workflow: string, query: string) =>
  github
    .get<{ workflow_runs: Run[] }>(`actions/workflows/${workflow}/runs?${query}`)
    .then((page) => page.workflow_runs);

const jobsOf = (github: GitHub, run: Run) =>
  github.get<{ jobs: Job[] }>(`actions/runs/${run.id}/jobs?per_page=100`).then((page) => page.jobs);

// Only a run that succeeded counts, as in deploy-production.yml's own comparison. One that
// failed may have deployed the marketing site anyway; comparing with the release before it
// only makes posts wait, never ships what was not released.
export async function lastRelease(
  github: GitHub,
  { excludeRunId }: { excludeRunId?: number } = {}
): Promise<Deployment | null> {
  const perPage = excludeRunId === undefined ? 1 : 5;
  const candidates = await runs(
    github,
    releaseWorkflow,
    `branch=main&status=success&per_page=${perPage}`
  );
  const run =
    excludeRunId === undefined
      ? candidates[0]
      : candidates.find((candidate) => candidate.id !== excludeRunId);
  if (!run) return null;
  const jobs = await jobsOf(github, run);
  const tag = releaseTag(jobs);
  if (!tag) throw new Error(`Release run ${run.id} names no release tag in its jobs.`);
  const commit = await github.get<{ sha: string }>(`commits/refs/tags/${tag}`);
  if (!isSha(commit.sha)) throw new Error(`The tag ${tag} names no commit.`);
  return {
    kind: 'release',
    sha: commit.sha,
    // Not the run's end: re-running a failed job of a release that left the marketing site alone
    // moves its end past a later Blog deploy, which would then be compared against the wrong commit.
    at: marketingDeployed(jobs)?.completed_at ?? run.created_at,
    label: `release ${tag}`,
  };
}

// By the deployment job rather than the run: a run whose check found nothing left to publish
// succeeds without deploying, and one whose announcement failed fails after deploying.
export async function lastBlogPublish(github: GitHub, scan = 20): Promise<Deployment | null> {
  const candidates = await runs(
    github,
    blogDeployWorkflow,
    `branch=main&status=completed&per_page=${scan}`
  );
  for (const run of candidates) {
    const commit = publishedCommit(run.display_title);
    if (!commit) continue;
    const job = marketingDeployed(await jobsOf(github, run));
    if (job) {
      return {
        kind: 'blog',
        sha: commit,
        at: job.completed_at!,
        label: `blog publish ${commit.slice(0, 7)}`,
      };
    }
  }
  return null;
}

export async function releaseRunning(github: GitHub): Promise<boolean> {
  const recent = await runs(github, releaseWorkflow, 'branch=main&per_page=10');
  return recent.some((run) => run.status !== 'completed');
}

export interface NonProdRange {
  sha: string;
  /** The commit of the successful non-prod run before it; null when there is none. */
  previous: string | null;
}

// What the run brought since the one before it is what a waiting post is announced for, once.
export async function nonProdRange(github: GitHub, runId?: number): Promise<NonProdRange> {
  const successful = await runs(github, nonProdWorkflow, 'branch=main&status=success&per_page=30');
  const index = runId === undefined ? 0 : successful.findIndex((run) => run.id === runId);
  const run = successful[index];
  if (!run) {
    throw new Error(
      runId === undefined
        ? 'No run of Deploy non-prod has succeeded on main.'
        : `Run ${runId} is not among the recent successful runs of Deploy non-prod on main.`
    );
  }
  return { sha: run.head_sha, previous: successful[index + 1]?.head_sha ?? null };
}

export async function nonProdRan(github: GitHub, commit: string): Promise<boolean> {
  const page = await github.get<{ total_count: number }>(
    `actions/workflows/${nonProdWorkflow}/runs?head_sha=${commit}&branch=main&status=success&per_page=1`
  );
  return page.total_count > 0;
}
