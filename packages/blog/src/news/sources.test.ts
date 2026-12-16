import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { bucharestDate } from '../chain';
import type { NewsItem } from './items';
import { chamberYearList } from './parsers';
import { NeedsRelay, type Reader } from './reader';
import { itmSites, type ScanContext, scanSources, Skipped, sources } from './sources';

const fixture = (name: string) =>
  readFileSync(new URL(`../../fixtures/news/${name}`, import.meta.url), 'utf8');

const pages: Record<string, string> = {
  'https://mmuncii.gov.ro/transparenta-decizionala/': fixture('mmuncii.html'),
  'https://mmuncii.gov.ro/ordonanta-de-urgenta-privind-munca-pe-platforme-digitale/':
    fixture('mmuncii-item.html'),
  'https://igsu.ro/comunicate-de-presa': fixture('igsu.html'),
};

const reader =
  (known: Record<string, string>, requested: string[] = []): Reader =>
  async (url) => {
    requested.push(url);
    const page = known[url];
    if (page === undefined) throw new Error(`${url} answered 404.`);
    return page;
  };

const context = (read: Reader): ScanContext => ({
  read,
  today: '2026-12-02',
  toDate: bucharestDate,
  monitor: null,
});

const only = (...ids: string[]) => sources.filter(([id]) => ids.includes(id));

const item = (date: string): NewsItem => ({ source: 'igsu', title: date, url: date, date });

describe('scanSources', () => {
  it("keeps a source's items in the window and reports how many it read", async () => {
    const requested: string[] = [];
    const { items, reports } = await scanSources(
      context(reader(pages, requested)),
      undefined,
      only('mmuncii', 'igsu')
    );
    expect(items.map((each) => `${each.source} ${each.date}`)).toEqual([
      'mmuncii 2026-11-27',
      'mmuncii 2026-11-26',
      'igsu 2026-11-27',
      'igsu 2026-11-27',
      'igsu 2026-11-26',
    ]);
    expect(reports).toEqual([
      {
        source: 'mmuncii',
        status: 'ok',
        read: 3,
        inWindow: 2,
        note: '1 page(s) not read for their documents',
      },
      { source: 'igsu', status: 'ok', read: 3, inWindow: 3, note: undefined },
    ]);
    expect(items[0]!.documents).toHaveLength(2);
    expect(requested).not.toContain('https://mmuncii.gov.ro/transparenta-decizionala/?_page=2');
  });

  it("leaves out Vietnam.vn's articles, which read like Romania's own law", async () => {
    const article = (title: string, publisher: string) =>
      `<item><title>${title} - ${publisher}</title><link>https://news.google.com/${publisher}</link><pubDate>Tue, 01 Dec 2026 09:00:00 GMT</pubDate><source url="https://x">${publisher}</source></item>`;
    const feed = `${article('Legea privind securitatea și sănătatea în muncă', 'Vietnam.vn')}${article('Legea 319/2006', 'Agerpres')}`;
    const { items } = await scanSources(
      context(async () => feed),
      undefined,
      only('google-news')
    );
    expect(new Set(items.map((each) => each.from))).toEqual(new Set(['Agerpres']));
  });

  it('reports a failed, a skipped and a relayed source without stopping the others', async () => {
    const lines: string[] = [];
    const { items, reports } = await scanSources(context(reader({})), (line) => lines.push(line), [
      [
        'monitor',
        () => Promise.reject(new Skipped('SUPABASE_URL and SUPABASE_SECRET_KEY are not set')),
      ],
      ['chamber', () => Promise.reject(new NeedsRelay('www.cdep.ro'))],
      ['senate', () => Promise.reject(new Error('www.senat.ro answered 503.'))],
      ['igsu', async () => ({ items: [item('2026-12-01'), item('2026-11-20')], read: 2 })],
    ]);
    expect(reports.map((report) => [report.source, report.status])).toEqual([
      ['monitor', 'skipped'],
      ['chamber', 'skipped'],
      ['senate', 'failed'],
      ['igsu', 'ok'],
    ]);
    expect(reports[1]!.note).toBe(
      'www.cdep.ro is read through a relay, and NEWS_RELAY_CDEP_ORIGIN is not set.'
    );
    expect(items.map((each) => each.date)).toEqual(['2026-12-01']);
    expect(lines).toContain('Senat: failed: www.senat.ro answered 503.');
  });

  it('fails a listing that gives no items, since its layout has likely changed', async () => {
    const { reports } = await scanSources(
      context(reader({ 'https://igsu.ro/comunicate-de-presa': '<html><body>nou</body></html>' })),
      undefined,
      only('igsu')
    );
    expect(reports[0]).toMatchObject({ status: 'failed', note: expect.stringMatching(/layout/) });
  });

  it("reads the Chamber's previous year while the new year's list is still empty", async () => {
    const empty = '<html><body><table></table></body></html>';
    const january = (lastYear: string) =>
      scanSources(
        {
          ...context(
            reader({
              [chamberYearList(2027)]: empty,
              [chamberYearList(2026)]: lastYear,
            })
          ),
          today: '2027-01-02',
        },
        undefined,
        only('chamber')
      );
    const ok = await january(fixture('chamber.html'));
    expect(ok.reports[0]!.status).toBe('ok');
    expect(ok.reports[0]!.read).toBeGreaterThan(0);
    const failed = await january(empty);
    expect(failed.reports[0]).toMatchObject({
      status: 'failed',
      note: expect.stringMatching(/layout/),
    });
  });

  it('fails the inspectorates when every site answers with no articles', async () => {
    const empty = '<html><body>nou</body></html>';
    const known = Object.fromEntries(
      Object.keys(itmSites).map((slug) => [`https://www.itm${slug}.ro/ro/articole/`, empty])
    );
    const { reports } = await scanSources(context(reader(known)), undefined, only('itm'));
    expect(reports[0]).toMatchObject({ status: 'failed', note: expect.stringMatching(/layout/) });
  });

  it('skips the monitor without the database', async () => {
    const { reports } = await scanSources(context(reader({})), undefined, only('monitor'));
    expect(reports[0]).toMatchObject({
      status: 'skipped',
      note: 'SUPABASE_URL and SUPABASE_SECRET_KEY are not set',
    });
  });

  it('asks the monitor for the changes seen since the day before the window', async () => {
    const asked: string[] = [];
    await scanSources(
      {
        ...context(reader({})),
        monitor: async (since) => {
          asked.push(since);
          return [];
        },
      },
      undefined,
      only('monitor')
    );
    expect(asked).toEqual(['2026-11-24T00:00:00.000Z']);
  });
});
