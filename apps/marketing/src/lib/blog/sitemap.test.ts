import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { blogLastmods } from './sitemap';

let directory: string | undefined;
afterEach(() => {
  if (directory) rmSync(directory, { recursive: true });
  directory = undefined;
});

function blog(posts: Record<string, string>): string {
  directory = mkdtempSync(join(tmpdir(), 'blog-'));
  for (const [slug, frontMatter] of Object.entries(posts)) {
    writeFileSync(join(directory, `${slug}.md`), `---\n${frontMatter}\n---\n\nText\n`);
  }
  return directory;
}

describe('sitemap dates', () => {
  it('dates each post by its update, else its publication', () => {
    const dates = blogLastmods(
      blog({
        nou: 'topics: [ssm]\npublished: 2026-12-03',
        revizuit: 'topics: [ssm]\npublished: 2026-12-03\nupdated: "2027-01-15"',
      })
    );
    expect(dates.get('/blog/nou/')).toBe('2026-12-03');
    expect(dates.get('/blog/revizuit/')).toBe('2027-01-15');
  });

  it.each([
    ['first', 'a', 'b'],
    ['last', 'b', 'a'],
  ])('dates each list by its newest post when that file is read %s', (_, newest, older) => {
    const dates = blogLastmods(
      blog({
        [newest]: 'topics: [ssm]\npublished: 2026-12-03',
        [older]: 'topics: [ssm]\npublished: 2026-11-01\nupdated: 2027-01-15',
        c: 'topics: [servicii-externe, su-psi]\npublished: 2026-10-01',
      })
    );
    expect(dates.get('/blog/')).toBe('2026-12-03');
    expect(dates.get('/blog/ssm/')).toBe('2026-12-03');
    expect(dates.get('/blog/su-psi/')).toBe('2026-10-01');
    expect(dates.get('/blog/servicii-externe/')).toBe('2026-10-01');
  });

  it('finds nothing while the blog has no folder', () => {
    expect(blogLastmods(join(tmpdir(), 'no-such-blog-folder'))).toEqual(new Map());
  });
});
