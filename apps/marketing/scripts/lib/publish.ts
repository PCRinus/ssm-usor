import console from 'node:console';

import {
  codeBlock,
  type DiscordMessage,
  type DiscordWebhook,
  discordWebhook,
} from '@ssm-usor/discord';
import { XMLParser } from 'fast-xml-parser';
import picomatch from 'picomatch';
import { parse } from 'yaml';

export const blogDirectory = 'apps/marketing/src/content/blog/';
export const blogImageDirectory = 'apps/marketing/src/assets/blog/posts/';
export const siteOrigin = 'https://ssmusor.ro';
export const blogUrl = `${siteOrigin}/blog/`;

// Public by design: IndexNow proves the site's ownership by this file on the site itself.
export const indexNowKey = 'e8a07972afb2d73b14c432a27e2442ca';
export const indexNowEndpoint = 'https://api.indexnow.org/indexnow';

export interface FileChange {
  status: 'added' | 'modified' | 'deleted';
  path: string;
}

export interface Deployment {
  kind: 'release' | 'blog';
  sha: string;
  at: string;
  label: string;
}

export interface Post {
  slug: string;
  title: string;
  url: string;
  change: 'added' | 'updated' | 'removed';
}

export type WaitReason = 'other-changes' | 'release-running';

export type PathPlan =
  | { kind: 'nothing'; reason: string }
  | {
      kind: 'wait';
      reason: WaitReason;
      blog: FileChange[];
      fresh: FileChange[];
      others: string[];
    }
  | { kind: 'deploy'; blog: FileChange[]; siteChanged?: boolean };

export type Decision =
  | { kind: 'nothing'; sha: string; baseline: Deployment; reason: string }
  | {
      kind: 'wait';
      sha: string;
      baseline: Deployment;
      reason: WaitReason;
      others: string[];
      posts: Post[];
      announce: Post[];
    }
  | { kind: 'deploy'; sha: string; baseline: Deployment; posts: Post[]; urls: string[] };

export function marketingPatterns(filtersYaml: string): string[] {
  const filters: unknown = parse(filtersYaml, { maxAliasCount: -1 });
  const marketing = (filters as Record<string, unknown> | null)?.marketing;
  if (!Array.isArray(marketing)) {
    throw new Error('.github/filters.yml has no marketing filter.');
  }
  const patterns = marketing.flat(Infinity);
  if (patterns.length === 0 || patterns.some((pattern) => typeof pattern !== 'string')) {
    throw new Error('The marketing filter in .github/filters.yml is not a list of paths.');
  }
  return patterns as string[];
}

const nameStatus: Record<string, FileChange['status']> = {
  A: 'added',
  M: 'modified',
  T: 'modified',
  D: 'deleted',
};

export function parseNameStatus(output: string): FileChange[] {
  const fields = output.split('\0').filter(Boolean);
  const changes: FileChange[] = [];
  for (let index = 0; index < fields.length; index += 2) {
    const code = fields[index]!;
    const path = fields[index + 1];
    const status = nameStatus[code[0]!];
    if (!path || !status) throw new Error(`Unexpected git diff entry: ${code} ${path ?? ''}`);
    changes.push({ status, path });
  }
  return changes;
}

export const isBlogFile = (path: string) =>
  path.startsWith(blogDirectory) || path.startsWith(blogImageDirectory);

export const isMarketingContentFile = (path: string) =>
  (path.startsWith('apps/marketing/src/') || path.startsWith('apps/marketing/public/')) &&
  !isBlogFile(path);

const postPattern = /^apps\/marketing\/src\/content\/blog\/([^/]+)\.md$/;

export function postSlug(path: string): string | null {
  return postPattern.exec(path)?.[1] ?? null;
}

export const postUrl = (slug: string) => `${siteOrigin}/blog/${slug}/`;

// The later deployment is the one production's marketing site runs: a rollback to an older tag
// after a blog publish of a newer commit takes the site back, and the next publish compares with
// what the rollback left.
export function chooseBaseline(
  release: Deployment | null,
  blog: Deployment | null
): Deployment | null {
  if (!release) return blog;
  if (!blog) return release;
  return Date.parse(blog.at) > Date.parse(release.at) ? blog : release;
}

export interface PlanInput {
  /** What differs between the commit production's marketing site runs and the new commit. */
  changes: FileChange[];
  /** What the non-prod run that triggered this brought; null when unknown, then all is new. */
  fresh: FileChange[] | null;
  patterns: string[];
  /** The new commit descends from the baseline and is not the baseline itself. */
  ahead: boolean;
  releaseRunning: boolean;
}

export function planPublish({
  changes,
  fresh,
  patterns,
  ahead,
  releaseRunning,
}: PlanInput): PathPlan {
  if (!ahead) {
    return { kind: 'nothing', reason: 'The commit is not ahead of what production runs.' };
  }
  const isMarketing = picomatch(patterns, { dot: true });
  const marketing = changes.filter((change) => isMarketing(change.path));
  const blog = marketing.filter((change) => isBlogFile(change.path));
  if (blog.length === 0) {
    return { kind: 'nothing', reason: 'No blog post differs from what production runs.' };
  }
  const others = marketing.filter((change) => !isBlogFile(change.path)).map(({ path }) => path);
  const freshPaths = fresh ? new Set(fresh.map(({ path }) => path)) : null;
  const freshBlog = freshPaths ? blog.filter(({ path }) => freshPaths.has(path)) : blog;
  if (others.length > 0) {
    return { kind: 'wait', reason: 'other-changes', blog, fresh: freshBlog, others };
  }
  if (releaseRunning) {
    return { kind: 'wait', reason: 'release-running', blog, fresh: freshBlog, others };
  }
  return { kind: 'deploy', blog };
}

export interface ReleasePlanInput {
  changes: FileChange[];
  ahead: boolean;
}

export function planRelease({ changes, ahead }: ReleasePlanInput): PathPlan {
  if (!ahead) {
    return { kind: 'nothing', reason: 'The commit is not ahead of what production runs.' };
  }
  const blog = changes.filter((change) => isBlogFile(change.path));
  const siteChanged = changes.some((change) => isMarketingContentFile(change.path));
  if (blog.length === 0 && !siteChanged) {
    return { kind: 'nothing', reason: 'No marketing page differs from what production runs.' };
  }
  return { kind: 'deploy', blog, ...(siteChanged ? { siteChanged: true } : {}) };
}

export interface PostSource {
  /** A file's text at the new commit, or at the baseline for a file the change removed. */
  read(path: string, at: 'new' | 'baseline'): string;
  posts(): string[];
}

export function frontMatterTitle(text: string): string | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return null;
  const data: unknown = parse(match[1]!);
  const title = (data as Record<string, unknown> | null)?.title;
  return typeof title === 'string' && title.trim() !== '' ? title.trim() : null;
}

// A post names its photo and drawings by their path (`../../assets/blog/posts/<file>`), and a
// drawing's phone version only by the drawing it belongs to.
export function postsShowing(asset: string, posts: { path: string; text: string }[]): string[] {
  if (!asset.startsWith(blogImageDirectory)) return [];
  const named = `assets/blog/posts/${asset.slice(blogImageDirectory.length).replace(/-narrow\.svg$/, '.svg')}`;
  return posts.filter(({ text }) => text.includes(named)).map(({ path }) => path);
}

export function resolvePosts(blog: FileChange[], source: PostSource): Post[] {
  const changes = new Map<string, FileChange['status']>();
  for (const change of blog) {
    if (postSlug(change.path)) changes.set(change.path, change.status);
  }
  const assets = blog.filter((change) => !postSlug(change.path));
  if (assets.length > 0) {
    const current = source.posts().map((path) => ({ path, text: source.read(path, 'new') }));
    for (const asset of assets) {
      for (const path of postsShowing(asset.path, current)) {
        if (!changes.has(path)) changes.set(path, 'modified');
      }
    }
  }
  return [...changes]
    .map(([path, status]) => {
      const slug = postSlug(path)!;
      const text = source.read(path, status === 'deleted' ? 'baseline' : 'new');
      return {
        slug,
        title: frontMatterTitle(text) ?? slug,
        url: postUrl(slug),
        change: status === 'added' ? 'added' : status === 'deleted' ? 'removed' : 'updated',
      } satisfies Post;
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

export function decide(
  plan: PathPlan,
  sha: string,
  baseline: Deployment,
  source: PostSource,
  siteUrls: string[] = []
): Decision {
  switch (plan.kind) {
    case 'nothing':
      return { kind: 'nothing', sha, baseline, reason: plan.reason };
    case 'wait':
      return {
        kind: 'wait',
        sha,
        baseline,
        reason: plan.reason,
        others: plan.others,
        posts: resolvePosts(plan.blog, source),
        announce: resolvePosts(plan.fresh, source).filter((post) => post.change !== 'removed'),
      };
    case 'deploy': {
      const posts = resolvePosts(plan.blog, source);
      // IndexNow takes removed addresses too, so search engines drop them sooner.
      const postUrls = posts.length > 0 ? [...posts.map((post) => post.url), blogUrl] : [];
      const urls = [...new Set([...(plan.siteChanged ? siteUrls : []), ...postUrls])];
      return { kind: 'deploy', sha, baseline, posts, urls };
    }
  }
}

const xmlParser = new XMLParser({
  ignoreAttributes: true,
  isArray: (name) => name === 'sitemap' || name === 'url',
});

function locsOf(entries: unknown): string[] {
  if (!Array.isArray(entries)) return [];
  return entries
    .map((entry) => (entry as { loc?: unknown } | null)?.loc)
    .filter((loc): loc is string => typeof loc === 'string' && loc.trim() !== '')
    .map((loc) => loc.trim());
}

export function parseSitemapXml(xml: string): { sitemaps: string[]; urls: string[] } {
  const parsed = xmlParser.parse(xml) as {
    sitemapindex?: { sitemap?: unknown };
    urlset?: { url?: unknown };
  };
  return {
    sitemaps: locsOf(parsed.sitemapindex?.sitemap),
    urls: locsOf(parsed.urlset?.url),
  };
}

export async function fetchSitemapUrls(
  origin = siteOrigin,
  fetcher: (input: string, init?: RequestInit) => Promise<Response> = (input, init) =>
    fetch(input, init)
): Promise<string[]> {
  const expectedOrigin = new URL(origin).origin;
  const readXml = async (url: string) => {
    const response = await fetcher(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`Sitemap ${url} answered ${response.status}.`);
    }
    return response.text();
  };

  const index = parseSitemapXml(await readXml(`${expectedOrigin}/sitemap-index.xml`));
  const urls = [...index.urls];
  for (const childUrl of index.sitemaps) {
    if (new URL(childUrl).origin !== expectedOrigin) continue;
    urls.push(...parseSitemapXml(await readXml(childUrl)).urls);
  }
  return [...new Set(urls.filter((url) => new URL(url).origin === expectedOrigin))];
}

export function indexNowBody(urls: string[]) {
  const host = new URL(siteOrigin).host;
  return {
    host,
    key: indexNowKey,
    keyLocation: `${siteOrigin}/${indexNowKey}.txt`,
    urlList: urls,
  };
}

const short = (sha: string) => sha.slice(0, 7);
const postLine = (post: Post) =>
  `- [${post.title}](${post.url})${post.change === 'updated' ? ' (updated)' : ''}`;
const maxPaths = 15;

export function liveMessage(
  decision: Extract<Decision, { kind: 'deploy' }>
): DiscordMessage | null {
  const live = decision.posts.filter((post) => post.change !== 'removed');
  if (live.length === 0) return null;
  return {
    content: [
      `📰 **${live.length === 1 ? 'Blog post live' : `${live.length} blog posts live`}** · production`,
      ...live.map(postLine),
    ].join('\n'),
  };
}

export function waitMessage(decision: Extract<Decision, { kind: 'wait' }>): DiscordMessage | null {
  if (decision.announce.length === 0) return null;
  const heading =
    decision.announce.length === 1
      ? 'Blog post waits'
      : `${decision.announce.length} blog posts wait`;
  const reason =
    decision.reason === 'release-running'
      ? 'A production release is running. The post goes live with it if the release includes the post, otherwise with the next merge to main.'
      : `The marketing site has other changes since production's ${decision.baseline.label}, so the post goes live with the next release:`;
  const paths = decision.others.slice(0, maxPaths);
  const more = decision.others.length - paths.length;
  return {
    content: [
      `🟡 **${heading}** · production`,
      ...decision.announce.map(postLine),
      reason,
      ...(paths.length > 0
        ? [codeBlock([...paths, ...(more > 0 ? [`… and ${more} more`] : [])].join('\n'))]
        : []),
    ].join('\n'),
  };
}

export function describeDecision(
  decision: Decision,
  { release }: { release?: string | boolean } = {}
): string {
  const lines = [
    `Commit ${decision.sha}, compared with ${decision.baseline.label} (${decision.baseline.sha}, deployed ${decision.baseline.at}).`,
  ];
  switch (decision.kind) {
    case 'nothing':
      lines.push(`${release ? 'Nothing to announce.' : 'Nothing to publish.'} ${decision.reason}`);
      break;
    case 'wait':
      lines.push(
        decision.reason === 'release-running'
          ? 'The posts wait: a production release is running.'
          : 'The posts wait for the next release: other marketing changes are not in production.',
        ...decision.posts.map((post) => `  ${post.change}: ${post.url} (${post.title})`),
        ...(decision.others.length > 0
          ? ['Other marketing changes:', ...decision.others.map((path) => `  ${path}`)]
          : [])
      );
      break;
    case 'deploy': {
      const heading =
        typeof release === 'string'
          ? `Release ${release} deployed commit ${short(decision.sha)} to production.`
          : release
            ? `Production release deployed commit ${short(decision.sha)}.`
            : `Deploy the marketing site alone to production, with commit ${short(decision.sha)}.`;
      lines.push(
        heading,
        ...decision.posts.map((post) => `  ${post.change}: ${post.url} (${post.title})`),
        decision.urls.length > 0
          ? `IndexNow: ${decision.urls.join(' ')}`
          : 'No address to send to IndexNow.'
      );
      break;
    }
  }
  return lines.join('\n');
}

export interface AnnounceTargets {
  indexNow?: (urls: string[]) => Promise<string>;
  webhook?: Pick<DiscordWebhook, 'enabled' | 'send'>;
  log?: (line: string) => void;
}

export async function announce(
  decision: Decision,
  {
    indexNow = submitIndexNow,
    webhook = discordWebhook(undefined),
    log = (line) => console.log(line),
  }: AnnounceTargets = {}
): Promise<void> {
  if (decision.kind === 'deploy' && decision.urls.length > 0) {
    try {
      log(await indexNow(decision.urls));
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      log(`::warning::The addresses were not sent to IndexNow: ${detail}`);
    }
  }

  const message =
    decision.kind === 'deploy'
      ? liveMessage(decision)
      : decision.kind === 'wait'
        ? waitMessage(decision)
        : null;
  if (!message) return;
  if (!webhook.enabled) {
    log('DISCORD_BLOG_WEBHOOK is not set, so nothing is posted to Discord:');
    log(message.content ?? '');
    return;
  }
  if (!(await webhook.send(message))) {
    log('::warning::The blog notice was not posted to Discord; see the log above.');
  }
}

export async function submitIndexNow(
  urls: string[],
  fetcher: (input: string, init?: RequestInit) => Promise<Response> = (input, init) =>
    fetch(input, init)
): Promise<string> {
  const response = await fetcher(indexNowEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(indexNowBody(urls)),
    signal: AbortSignal.timeout(20_000),
  });
  await response.body?.cancel().catch(() => {});
  // 202 means the key is still being checked, which IndexNow counts as received.
  if (response.status !== 200 && response.status !== 202) {
    throw new Error(`IndexNow answered ${response.status}.`);
  }
  return `IndexNow received ${urls.length} addresses (${response.status}).`;
}
