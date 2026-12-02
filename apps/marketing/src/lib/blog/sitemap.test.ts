import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { postLastmods, withPostLastmod } from './sitemap';

let directory: string | undefined;
afterEach(() => {
  if (directory) rmSync(directory, { recursive: true });
  directory = undefined;
});

describe('sitemap dates', () => {
  it('dates each post by its update, else its publication', () => {
    directory = mkdtempSync(join(tmpdir(), 'blog-'));
    writeFileSync(
      join(directory, 'nou.md'),
      '---\ntitle: "A"\npublished: 2026-12-03\n---\n\nText\n'
    );
    writeFileSync(
      join(directory, 'revizuit.md'),
      '---\ntitle: "B"\npublished: 2026-12-03\nupdated: "2027-01-15"\n---\n\nText\n'
    );

    expect(postLastmods(directory)).toEqual(
      new Map([
        ['/blog/nou/', '2026-12-03'],
        ['/blog/revizuit/', '2027-01-15'],
      ])
    );
  });

  it('finds nothing while the blog has no folder', () => {
    expect(postLastmods(join(tmpdir(), 'no-such-blog-folder'))).toEqual(new Map());
  });

  it('leaves every other page as the sitemap made it', () => {
    const dates = new Map([['/blog/nou/', '2026-12-03']]);
    expect(withPostLastmod({ url: 'https://ssmusor.ro/blog/nou/' }, dates)).toEqual({
      url: 'https://ssmusor.ro/blog/nou/',
      lastmod: '2026-12-03',
    });
    expect(withPostLastmod({ url: 'https://ssmusor.ro/preturi/' }, dates)).toEqual({
      url: 'https://ssmusor.ro/preturi/',
    });
  });
});
