import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { blogLabel, createGitHub, gitAt } from './github';

function repository() {
  const folder = mkdtempSync(join(tmpdir(), 'blog-git-'));
  const remote = join(folder, 'remote.git');
  const work = join(folder, 'work');
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', remote]);
  execFileSync('git', ['clone', '--quiet', remote, work], { stdio: 'ignore' });
  git(work, 'config', 'user.name', 'Test');
  git(work, 'config', 'user.email', 'test@example.com');
  git(work, 'config', 'commit.gpgsign', 'false');
  git(work, 'config', 'core.hooksPath', '/dev/null');
  writeFileSync(join(work, 'README.md'), 'x\n');
  git(work, 'add', 'README.md');
  git(work, 'commit', '--quiet', '-m', 'first');
  git(work, 'push', '--quiet', 'origin', 'main');
  return { work, root: pathToFileURL(`${work}/`), git: (...args: string[]) => git(work, ...args) };
}

describe('gitAt', () => {
  it('commits the post and its photo on its branch, pushes it and goes back', () => {
    const repo = repository();
    const git = gitAt(repo.root);
    const path = 'apps/marketing/src/content/blog/a.md';
    const photo = 'apps/marketing/src/assets/blog/posts/a.jpg';
    mkdirSync(join(repo.work, 'apps/marketing/src/content/blog'), { recursive: true });
    mkdirSync(join(repo.work, 'apps/marketing/src/assets/blog/posts'), { recursive: true });
    writeFileSync(join(repo.work, path), '---\ntitle: A\n---\n');
    writeFileSync(join(repo.work, photo), 'jpeg');
    git.assertClean('apps/marketing/src/content/blog/b.md');
    expect(() => git.assertClean('apps/marketing/src/content/blog/b.md', photo)).toThrow(
      /posts\/a\.jpg has uncommitted/
    );
    expect(git.remoteHead('blog/a')).toBeNull();
    git.commit('blog/a', [path, photo], 'feat(blog): draft „A”');
    expect(repo.git('show', '--name-only', '--format=', 'blog/a').split('\n').sort()).toEqual([
      photo,
      path,
    ]);
    git.push('blog/a', null);
    git.switchTo('main');
    expect(git.currentBranch()).toBe('main');
    expect(git.remoteHead('blog/a')).toBe(repo.git('rev-parse', 'blog/a'));
    expect(repo.git('log', '-1', '--format=%s', 'blog/a')).toBe('feat(blog): draft „A”');
  });

  it('refuses to replace a branch that moved since the run looked', () => {
    const repo = repository();
    const git = gitAt(repo.root);
    const path = 'a.md';
    writeFileSync(join(repo.work, path), 'one\n');
    git.commit('blog/a', [path], 'one');
    git.push('blog/a', null);
    const seen = git.remoteHead('blog/a');
    writeFileSync(join(repo.work, path), 'two\n');
    git.commit('blog/a', [path], 'two');
    git.push('blog/a', seen);
    writeFileSync(join(repo.work, path), 'three\n');
    git.commit('blog/a', [path], 'three');
    expect(() => git.push('blog/a', seen)).toThrow();
  });
});

describe('createGitHub', () => {
  it('opens the pull request as the App, as a draft when asked, and labels it', async () => {
    const calls: { method: string; url: string; auth: string; body: unknown }[] = [];
    const github = createGitHub({
      repository: 'PCRinus/ssm-usor',
      token: 'workflow',
      appToken: 'app',
      fetcher: async (url, init) => {
        const headers = init!.headers as Record<string, string>;
        calls.push({
          method: init!.method ?? 'GET',
          url: String(url),
          auth: headers.Authorization!,
          body: init!.body ? JSON.parse(String(init!.body)) : undefined,
        });
        if (String(url).endsWith(`/labels/${blogLabel.name}`))
          return new Response('', { status: 404 });
        return Response.json({
          number: 7,
          html_url: 'https://github.com/PCRinus/ssm-usor/pull/7',
          draft: true,
        });
      },
    });
    const pull = await github.openPull({
      title: 'feat(blog): A',
      body: 'B',
      branch: 'blog/a',
      base: 'main',
      draft: true,
    });
    expect(pull).toEqual({
      number: 7,
      url: 'https://github.com/PCRinus/ssm-usor/pull/7',
      draft: true,
    });
    expect(
      calls.map((call) => [
        call.method,
        call.url.replace('https://api.github.com/repos/PCRinus/ssm-usor', ''),
      ])
    ).toEqual([
      ['POST', '/pulls'],
      ['GET', '/labels/blog'],
      ['POST', '/labels'],
      ['POST', '/issues/7/labels'],
    ]);
    expect(calls.every((call) => call.auth === 'Bearer app')).toBe(true);
    expect(calls[0]!.body).toMatchObject({ head: 'blog/a', base: 'main', draft: true });
  });

  it('finds an open pull request of the branch with the workflow token', async () => {
    const urls: string[] = [];
    const github = createGitHub({
      repository: 'PCRinus/ssm-usor',
      token: 'workflow',
      appToken: 'app',
      fetcher: async (url) => {
        urls.push(String(url));
        return Response.json([]);
      },
    });
    expect(await github.openPullFor('blog/a')).toBeNull();
    expect(urls[0]).toContain('/pulls?head=PCRinus%3Ablog%2Fa&state=open');
  });
});
