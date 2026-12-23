import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { briefOf, parseBacklog, pickEntry } from './backlog';
import { parseReference } from './law';

const backlog = parseBacklog(readFileSync(new URL('../backlog.yaml', import.meta.url), 'utf8'));

describe('the backlog', () => {
  it('holds valid entries whose every source reads as a reference', () => {
    expect(backlog.length).toBeGreaterThan(0);
    for (const entry of backlog) {
      for (const source of entry.sources) {
        for (const article of source.articles) expect(() => parseReference(article)).not.toThrow();
      }
    }
  });
});

describe('parseBacklog', () => {
  const entry = (slug: string) => `
- slug: ${slug}
  topics: [ssm]
  phrase: p
  reader: r
  outcome: o
  outline: [a]
  sources:
    - act: hg-1425-2006
      portalId: 76337
      articles: ['art. 34']
`;

  it('refuses a slug listed twice', () => {
    expect(() => parseBacklog(entry('a') + entry('a'))).toThrow(/twice/);
  });

  it('refuses a slug with diacritics or capitals', () => {
    expect(() => parseBacklog(entry('instruirea-periodică'))).toThrow();
    expect(() => parseBacklog(entry('Instruirea'))).toThrow();
  });

  it('refuses an unknown or repeated topic', () => {
    expect(() => parseBacklog(entry('a').replace('topics: [ssm]', 'topics: [blog]'))).toThrow();
    expect(() => parseBacklog(entry('a').replace('topics: [ssm]', 'topics: [ssm, ssm]'))).toThrow();
  });

  it('accepts lei: old or lei: new on a source and refuses any other value', () => {
    const withLei = (value: string) => `${entry('a')}      lei: ${value}\n`;
    expect(parseBacklog(withLei('old'))[0]!.sources[0]!.lei).toBe('old');
    expect(parseBacklog(withLei('new'))[0]!.sources[0]!.lei).toBe('new');
    expect(() => parseBacklog(withLei('uncertain'))).toThrow();
  });
});

describe('pickEntry', () => {
  const entries = parseBacklog(`
- { slug: a, topics: [ssm], phrase: p, reader: r, outcome: o, outline: [x], sources: [{ act: hg-1425-2006, portalId: 1, articles: ['art. 1'] }] }
- { slug: b, topics: [ssm], phrase: p, reader: r, outcome: o, outline: [x], sources: [{ act: hg-1425-2006, portalId: 1, articles: ['art. 1'] }] }
`);

  it('takes the first entry without a post', () => {
    expect(pickEntry(entries, (slug) => slug === 'a')?.slug).toBe('b');
  });

  it('takes nothing when every entry has a post', () => {
    expect(pickEntry(entries, () => true)).toBeNull();
  });

  it('takes the named entry even when its post exists', () => {
    expect(pickEntry(entries, () => true, 'a')?.slug).toBe('a');
  });

  it('refuses a slug the backlog does not have', () => {
    expect(() => pickEntry(entries, () => false, 'c')).toThrow(/no entry c/);
  });
});

describe('briefOf', () => {
  it('writes the brief the writer and the reviewer get', () => {
    expect(briefOf(backlog[0]!)).toMatch(/^## Brief\n\n- Search phrase: "/);
  });
});
