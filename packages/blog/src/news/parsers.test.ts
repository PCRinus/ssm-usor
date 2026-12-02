import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { bucharestDate } from '../chain';
import { monitorItems, type MonitorRow } from './monitor';
import {
  documentsOn,
  parseChamberList,
  parseGoogleNews,
  parseIgsu,
  parseInspectiaMuncii,
  parseItmArticles,
  parseMmuncii,
  parseSenateBill,
  parseSenateSearch,
  senateFormFields,
} from './parsers';

const fixture = (name: string) =>
  readFileSync(new URL(`../../fixtures/news/${name}`, import.meta.url), 'utf8');

describe('parseMmuncii', () => {
  it('reads each consultation with its date and its own page as the official one', () => {
    const items = parseMmuncii(fixture('mmuncii.html'));
    expect(items).toHaveLength(3);
    expect(items[0]).toEqual({
      source: 'mmuncii',
      title: 'Ordonanță de urgență privind munca pe platforme digitale',
      url: 'https://mmuncii.gov.ro/ordonanta-de-urgenta-privind-munca-pe-platforme-digitale/',
      date: '2026-11-27',
      official: 'https://mmuncii.gov.ro/ordonanta-de-urgenta-privind-munca-pe-platforme-digitale/',
    });
    expect(items.map((item) => item.date)).toEqual(['2026-11-27', '2026-11-26', '2026-11-17']);
  });
});

describe('documentsOn', () => {
  it("keeps the documents on the page's own host", () => {
    const page = 'https://mmuncii.gov.ro/ordonanta-de-urgenta-privind-munca-pe-platforme-digitale/';
    expect(documentsOn(fixture('mmuncii-item.html'), page)).toEqual([
      'https://mmuncii.gov.ro/wp-content/uploads/2026/11/OUG-munca-pe-platforme-pt-site.pdf',
      'https://mmuncii.gov.ro/wp-content/uploads/2026/11/NF-OUG-platforme-pt-site.pdf',
    ]);
  });
});

describe('the Senate', () => {
  it('reads the bills of a title search, with the page of each', () => {
    const bills = parseSenateSearch(fixture('senate-search.html'));
    expect(bills.map((bill) => bill.number)).toEqual(['L610/2025', 'L475/2025', 'L148/2021']);
    expect(bills[0]).toEqual({
      number: 'L610/2025',
      year: 2025,
      title:
        'Proiect de lege pentru completarea Legii securităţii şi sănătăţii în muncă nr.319/2006',
      stage: 'Trimis la Cameră pentru dezbatere',
      url: 'https://www.senat.ro/legis/lista.aspx?nr_cls=L610&an_cls=2025',
    });
  });

  it("dates a bill by its latest step up to today, without the step's file names", () => {
    const { latest, stage } = parseSenateBill(fixture('senate-bill.html'), '2026-12-02');
    expect(stage).toBe('Trimis la Cameră pentru dezbatere');
    expect(latest?.date).toBe('2026-02-23');
    expect(parseSenateBill(fixture('senate-bill.html'), '2026-02-05').latest?.date).toBe(
      '2026-02-04'
    );
  });

  it("lists the bill's forms as its documents", () => {
    const url = 'https://www.senat.ro/legis/lista.aspx?nr_cls=L610&an_cls=2025';
    const documents = documentsOn(fixture('senate-bill.html'), url);
    expect(documents).toContain('https://www.senat.ro/legis/PDF/2025/25L610FG.PDF?nocache=true');
    expect(documents.length).toBeLessThanOrEqual(6);
  });

  it("carries the form's hidden fields into the search", () => {
    const fields = senateFormFields(
      '<input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="a&amp;b" /><input type="text" name="q" value="x" />'
    );
    expect(fields).toEqual({ __VIEWSTATE: 'a&b' });
  });
});

describe('parseChamberList', () => {
  it('dates each bill by its stage and links its page on the Chamber', () => {
    const items = parseChamberList(fixture('chamber.html'));
    expect(items).toHaveLength(4);
    expect(items[2]).toEqual({
      source: 'chamber',
      title:
        'Proiect de Lege pentru completarea Legii securităţii şi sănătăţii în muncă nr.319/2006',
      url: 'https://www.cdep.ro/ords/pls/proiecte/upl_pck2015.proiect?cam=2&idp=22994',
      date: '2026-02-23',
      excerpt: 'PL-x 83/23.02.2026; stadiu: la comisii',
      official: 'https://www.cdep.ro/ords/pls/proiecte/upl_pck2015.proiect?cam=2&idp=22994',
    });
    expect(items[3]!.date).toBe('2026-11-04');
  });
});

describe('parseInspectiaMuncii', () => {
  it('titles a press release by its summary, since its heading only names the date', () => {
    const items = parseInspectiaMuncii(fixture('inspectia-muncii.html'));
    expect(items).toHaveLength(3);
    expect(items[0]!.date).toBe('2026-11-23');
    expect(items[0]!.excerpt).toBe('COMUNICAT DE PRESĂ - 23.11.2026');
    expect(items[0]!.title).toMatch(/^Cum arată relația angajator/);
    expect(items[0]!.url).toBe(
      'https://www.inspectiamuncii.ro/mass-media/-/asset_publisher/PVHBHFB3bupz/content/comunicat-de-presa-23-11-2026'
    );
  });
});

describe('parseItmArticles', () => {
  it('names the inspectorate and resolves links on its own site', () => {
    const items = parseItmArticles(fixture('itm.html'), 'https://www.itmiasi.ro', 'ITM Iași');
    expect(items[0]).toEqual({
      source: 'itm',
      from: 'ITM Iași',
      title: 'Temperaturi extreme - crescute',
      url: 'https://www.itmiasi.ro/ro/articole/show/temperaturi-extreme/',
      date: '2026-06-29',
      official: 'https://www.itmiasi.ro/ro/articole/show/temperaturi-extreme/',
    });
    expect(items).toHaveLength(3);
  });
});

describe('parseIgsu', () => {
  it('reads the Romanian dates and the summaries', () => {
    const items = parseIgsu(fixture('igsu.html'));
    expect(items.map((item) => item.date)).toEqual(['2026-11-27', '2026-11-27', '2026-11-26']);
    expect(items[0]!.url).toBe(
      'https://igsu.ro/comunicate-de-presa/masuri-dispuse-in-minivacanta-de-sfantul-andrei-si-1-decembrie-4327'
    );
    expect(items[2]!.excerpt).toBe(
      'În cursul zilei de ieri, 25 noiembrie, pompierii au gestionat peste 1.600 de misiuni.'
    );
  });
});

describe('parseGoogleNews', () => {
  it('drops the publisher from the title and dates the item in Bucharest', () => {
    const items = parseGoogleNews(fixture('google-news.xml'), bucharestDate);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({
      source: 'google-news',
      from: 'Avocatnet.ro',
      title:
        'Ești în delegație în străinătate și ți se cere să mergi la muncă când sunt sărbătorile legale? Ce prevede legea, mai exact',
      date: '2026-11-25',
    });
    expect(items[0]!.url).toMatch(/^https:\/\/news\.google\.com\/rss\/articles\//);
    expect(items.every((item) => item.official === undefined)).toBe(true);
  });
});

describe('monitorItems', () => {
  const rows = JSON.parse(fixture('monitor-changes.json')) as MonitorRow[];

  it('names the act, its new form, what amended it and the official amending act', () => {
    const [first] = monitorItems(rows, bucharestDate);
    expect(first).toEqual({
      source: 'monitor',
      title:
        'Normele metodologice de aplicare a Legii securității și sănătății în muncă nr. 319/2006: formă consolidată din 2026-11-27',
      url: 'https://legislatie.just.ro/Public/DetaliiDocument/76337',
      date: '2026-11-28',
      excerpt:
        'modificat de HOTĂRÂRE nr. 955 din 20 noiembrie 2026; unități: art. 34, anexa nr. 10; schimbă textul citat în documente',
      official: 'https://legislatie.just.ro/Public/DetaliiDocument/301234',
    });
  });

  it('dates a change by when Bucharest saw it, and survives empty details', () => {
    const second = monitorItems(rows, bucharestDate)[1]!;
    expect(second.date).toBe('2026-11-25');
    expect(second.excerpt).toBeUndefined();
    expect(second.official).toBeUndefined();
  });

  it('leaves out a form only a template registration recorded, but keeps one it answered later', () => {
    expect(monitorItems(rows, bucharestDate)).toHaveLength(2);
    const registered = rows[2]!;
    const answeredLater = { ...registered, seen_at: '2026-11-25T03:00:00+00:00' };
    expect(monitorItems([answeredLater], bucharestDate)).toHaveLength(1);
  });
});
