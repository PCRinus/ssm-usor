import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const blogLabel = {
  name: 'blog',
  color: '1d76db',
  description: 'A draft post for the blog on ssmusor.ro (ADR 047)',
};

export const branchOf = (slug: string) => `blog/${slug}`;

export interface Git {
  currentBranch(): string;
  assertClean(...paths: string[]): void;
  remoteHead(branch: string): string | null;
  commit(branch: string, paths: string[], message: string): void;
  push(branch: string, expected: string | null): void;
  switchTo(branch: string): void;
}

// The checkout keeps no credentials (blog-draft.yml): the App's token reaches git only for the
// calls that talk to GitHub, through a helper that reads it from that one call's environment.
const tokenHelper =
  '!f() { test "$1" = get && echo username=x-access-token && echo "password=$BLOG_PUSH_TOKEN"; }; f';

export function gitAt(root: URL, pushToken?: string): Git {
  const cwd = fileURLToPath(root);
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const remote = (...args: string[]) =>
    pushToken
      ? execFileSync(
          'git',
          ['-c', 'credential.helper=', '-c', `credential.helper=${tokenHelper}`, ...args],
          {
            cwd,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            env: { ...process.env, BLOG_PUSH_TOKEN: pushToken, GIT_TERMINAL_PROMPT: '0' },
          }
        ).trim()
      : git(...args);
  return {
    currentBranch: () => git('rev-parse', '--abbrev-ref', 'HEAD'),
    assertClean(...paths) {
      for (const path of paths) {
        if (git('status', '--porcelain', '--', path)) {
          throw new Error(`${path} has uncommitted changes; commit or remove them first.`);
        }
      }
    },
    remoteHead(branch) {
      const line = remote('ls-remote', 'origin', `refs/heads/${branch}`);
      return line ? line.split(/\s+/)[0]! : null;
    },
    commit(branch, paths, message) {
      git('switch', '-C', branch);
      git('add', '--', ...paths);
      git('commit', '--quiet', '-m', message);
    },
    // Only this workflow writes the branch; a run that pushed and then failed to open the pull
    // request leaves it for the next run to replace, and the lease refuses it if anyone moved it.
    push(branch, expected) {
      const ref = `refs/heads/${branch}`;
      remote('push', `--force-with-lease=${ref}:${expected ?? ''}`, 'origin', `HEAD:${ref}`);
    },
    switchTo(branch) {
      git('switch', branch);
    },
  };
}

export type PullRequest = { number: number; url: string; draft: boolean };

export interface GitHub {
  openPullFor(branch: string): Promise<PullRequest | null>;
  openPull(input: {
    title: string;
    body: string;
    branch: string;
    base: string;
    draft: boolean;
  }): Promise<PullRequest>;
}

export function createGitHub({
  repository,
  token,
  appToken,
  fetcher = fetch,
}: {
  repository: string;
  token: string;
  // One opened with the workflow's own token starts no CI.
  appToken: string;
  fetcher?: typeof fetch;
}): GitHub {
  const [owner] = repository.split('/');
  async function call<T>(
    path: string,
    {
      method = 'GET',
      body,
      as = token,
      missing = false,
    }: { method?: string; body?: unknown; as?: string; missing?: boolean } = {}
  ): Promise<{ status: number; data: T }> {
    const response = await fetcher(`https://api.github.com/repos/${repository}${path}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${as}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'ssm-usor-blog',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 404 && missing) return { status: 404, data: null as T };
    if (!response.ok) {
      const text = (await response.text()).slice(0, 300);
      throw new Error(`GitHub answered ${response.status} to ${method} ${path}: ${text}`);
    }
    return { status: response.status, data: (await response.json()) as T };
  }
  type Item = { number: number; html_url: string; draft?: boolean };
  const pull = (item: Item): PullRequest => ({
    number: item.number,
    url: item.html_url,
    draft: Boolean(item.draft),
  });

  return {
    async openPullFor(branch) {
      const { data } = await call<Item[]>(
        `/pulls?head=${encodeURIComponent(`${owner}:${branch}`)}&state=open&per_page=1`
      );
      return data[0] ? pull(data[0]) : null;
    },
    async openPull({ title, body, branch, base, draft }) {
      const { data } = await call<Item>('/pulls', {
        method: 'POST',
        as: appToken,
        body: { title, head: branch, base, body, draft, maintainer_can_modify: true },
      });
      const { status } = await call(`/labels/${blogLabel.name}`, { as: appToken, missing: true });
      if (status === 404) await call('/labels', { method: 'POST', as: appToken, body: blogLabel });
      await call(`/issues/${data.number}/labels`, {
        method: 'POST',
        as: appToken,
        body: { labels: [blogLabel.name] },
      });
      return pull(data);
    },
  };
}
