import { absolute, decodeEntities, textOf, withoutQuery } from './html';
import { type NewsItem, numericDate, romanianDate } from './items';

export const mmunciiListing = 'https://mmuncii.gov.ro/transparenta-decizionala/';

export function parseMmuncii(html: string): NewsItem[] {
  const items: NewsItem[] = [];
  const pattern =
    /<h4 class="pt-cv-title"><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a><\/h4>[\s\S]*?<time datetime="(\d{4}-\d{2}-\d{2})/g;
  for (const [, href, title, date] of html.matchAll(pattern)) {
    const url = absolute(href!, mmunciiListing);
    if (!url) continue;
    items.push({ source: 'mmuncii', title: textOf(title!), url, date: date!, official: url });
  }
  return items;
}

const documentLink = /href=["']([^"']+\.(?:pdf|docx?|zip)(?:\?[^"']*)?)["']/gi;

export function documentsOn(html: string, pageUrl: string, limit = 6) {
  const host = new URL(pageUrl).host;
  const found: string[] = [];
  for (const [, href] of html.matchAll(documentLink)) {
    const url = absolute(href!, pageUrl);
    if (!url || new URL(url).host !== host || found.includes(url)) continue;
    found.push(url);
    if (found.length === limit) break;
  }
  return found;
}

export type SenateBill = {
  number: string;
  year: number;
  title: string;
  stage: string;
  url: string;
};

export const senateList = 'https://www.senat.ro/legis/lista.aspx';

export function parseSenateSearch(html: string): SenateBill[] {
  const bills: SenateBill[] = [];
  for (const [row] of html.matchAll(/<tr[\s\S]*?<\/tr>/g)) {
    const number = />\s*([BL])(\d+)\/(\d{4})\s*</.exec(row);
    const title = /<b>([\s\S]*?)<\/b>/.exec(row);
    if (!number || !title) continue;
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)];
    const [, letter, digits, year] = number;
    bills.push({
      number: `${letter}${digits}/${year}`,
      year: Number(year),
      title: textOf(title[1]!),
      stage: textOf(cells.at(-1)?.[1] ?? ''),
      url: `${senateList}?nr_cls=${letter}${digits}&an_cls=${year}`,
    });
  }
  return bills;
}

export function senateFormFields(html: string) {
  const fields: Record<string, string> = {};
  for (const [tag] of html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const name = /name="([^"]+)"/.exec(tag)?.[1];
    if (name) fields[name] = decodeEntities(/value="([^"]*)"/.exec(tag)?.[1] ?? '');
  }
  return fields;
}

export function parseSenateBill(html: string, today: string) {
  const start = html.indexOf('Derularea procedurii legislative');
  const procedure = start < 0 ? '' : html.slice(start);
  let latest: { date: string; action: string } | null = null;
  for (const [, cell, action] of procedure.matchAll(
    /<td>\s*(\d{2}-\d{2}-\d{4})\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/g
  )) {
    const date = numericDate(cell!);
    if (!date || date > today || (latest && latest.date > date)) continue;
    latest = { date, action: textOf(action!.replace(/<a[\s\S]*?<\/a>/g, '')) };
  }
  const stage = /Stadiu:\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/.exec(html);
  return { latest, stage: stage ? textOf(stage[1]!) : null };
}

export const chamberOrigin = 'https://www.cdep.ro';

export const chamberYearList = (year: number) =>
  `${chamberOrigin}/ords/pls/proiecte/upl_pck2015.lista?anp=${year}`;

export function parseChamberList(html: string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const [row] of html.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/g)) {
    const link = /<a href="([^"]*upl_pck2015\.proiect[^"]*)">([\s\S]*?)<\/a>/.exec(row);
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => cell[1]!);
    if (!link || cells.length < 4) continue;
    const stageCell = cells[3]!;
    const date = numericDate(stageCell.slice(stageCell.lastIndexOf('<br')));
    const url = absolute(link[1]!, chamberOrigin);
    if (!date || !url) continue;
    items.push({
      source: 'chamber',
      title: textOf(cells[2]!),
      url,
      date,
      excerpt: `${textOf(link[2]!)}; stadiu: ${textOf(stageCell.replace(/\d{2}\.\d{2}\.\d{4}/, ''))}`,
      official: url,
    });
  }
  return items;
}

export const inspectiaMunciiMedia = 'https://www.inspectiamuncii.ro/mass-media';

export function parseInspectiaMuncii(html: string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const block of html.split('class="asset-abstract').slice(1)) {
    const heading = /<span class="taglib-text ">([\s\S]*?)<\/span>/.exec(block);
    const summary = /<div class="asset-summary">([\s\S]*?)<\/div>/.exec(block);
    const href = /<div class="asset-more">\s*<a href="([^"]+)"/.exec(block);
    if (!heading || !href) continue;
    const date = numericDate(textOf(heading[1]!));
    const link = absolute(href[1]!, inspectiaMunciiMedia);
    if (!date || !link) continue;
    const url = withoutQuery(link);
    const label = textOf(heading[1]!);
    items.push({
      source: 'inspectia-muncii',
      // The heading only says "COMUNICAT DE PRESĂ - <date>"; the summary is what the press repeats.
      title: summary ? textOf(summary[1]!) || label : label,
      url,
      date,
      excerpt: label,
      official: url,
    });
  }
  return items;
}

export function parseItmArticles(html: string, origin: string, name: string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const block of html.split('class="recent-content').slice(1)) {
    const heading = /<h3><a href="([^"]+)">([\s\S]*?)<\/a><\/h3>/.exec(block);
    const date = />\s*(\d{2}\.\d{2}\.\d{4})\s*</.exec(block);
    if (!heading || !date) continue;
    const url = absolute(heading[1]!, origin);
    const iso = numericDate(date[1]!);
    if (!url || !iso) continue;
    items.push({
      source: 'itm',
      from: name,
      title: textOf(heading[2]!),
      url,
      date: iso,
      official: url,
    });
  }
  return items;
}

export const igsuPressReleases = 'https://igsu.ro/comunicate-de-presa';

export function parseIgsu(html: string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const block of html.split('<div class="article">').slice(1)) {
    const link = /<a href="([^"]+)"[^>]*>\s*<h2[^>]*>([\s\S]*?)<\/h2>/.exec(block);
    const meta = /<div class="article-meta">([\s\S]*?)<\/div>/.exec(block);
    const summary = /<div class="article-meta">[\s\S]*?<\/div>\s*<div>([\s\S]*?)<\/div>/.exec(
      block
    );
    if (!link || !meta) continue;
    const url = absolute(link[1]!, igsuPressReleases);
    const date = romanianDate(textOf(meta[1]!));
    if (!url || !date) continue;
    items.push({
      source: 'igsu',
      title: textOf(link[2]!),
      url,
      date,
      excerpt: summary ? textOf(summary[1]!) : undefined,
      official: url,
    });
  }
  return items;
}

const tag = (xml: string, name: string) => {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml);
  return match ? decodeEntities(match[1]!.replace(/^<!\[CDATA\[|\]\]>$/g, '')).trim() : null;
};

export function parseGoogleNews(xml: string, toDate: (date: Date) => string): NewsItem[] {
  const items: NewsItem[] = [];
  for (const [item] of xml.matchAll(/<item>[\s\S]*?<\/item>/g)) {
    const title = tag(item, 'title');
    const link = tag(item, 'link');
    const published = tag(item, 'pubDate');
    const publisher = tag(item, 'source');
    const when = published ? new Date(published) : null;
    if (!title || !link || !when || Number.isNaN(when.getTime())) continue;
    const suffix = publisher ? ` - ${publisher}` : null;
    items.push({
      source: 'google-news',
      from: publisher ?? undefined,
      title: suffix && title.endsWith(suffix) ? title.slice(0, -suffix.length).trim() : title,
      url: link,
      date: toDate(when),
    });
  }
  return items;
}
