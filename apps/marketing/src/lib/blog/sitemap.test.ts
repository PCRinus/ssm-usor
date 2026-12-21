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

describe('sitemap dates', () => {
  it('dates each post by its update, else its publication, and each list by its newest post', () => {
    directory = mkdtempSync(join(tmpdir(), 'blog-'));
    writeFileSync(
      join(directory, 'nou.md'),
      '---\ntitle: "A"\ntopic: ssm\npublished: 2026-12-03\n---\n\nText\n'
    );
    writeFileSync(
      join(directory, 'revizuit.md'),
      '---\ntitle: "B"\ntopic: su-psi\npublished: 2026-12-01\nupdated: "2027-01-15"\n---\n\nText\n'
    );

    expect(blogLastmods(directory)).toEqual(
      new Map([
        ['/blog/nou/', '2026-12-03'],
        ['/blog/revizuit/', '2027-01-15'],
        ['/blog/', '2026-12-03'],
        ['/blog/ssm/', '2026-12-03'],
        ['/blog/su-psi/', '2026-12-01'],
      ])
    );
  });

  it('finds nothing while the blog has no folder', () => {
    expect(blogLastmods(join(tmpdir(), 'no-such-blog-folder'))).toEqual(new Map());
  });
});
