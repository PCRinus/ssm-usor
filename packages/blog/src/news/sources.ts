import {
  inWindow,
  type NewsItem,
  type SourceId,
  sourceNames,
  touchesWatchedLaw,
  windowStart,
} from './items';
import {
  chamberYearList,
  documentsOn,
  igsuPressReleases,
  inspectiaMunciiMedia,
  mmunciiListing,
  parseChamberList,
  parseGoogleNews,
  parseIgsu,
  parseInspectiaMuncii,
  parseItmArticles,
  parseMmuncii,
  parseSenateBill,
  parseSenateSearch,
  type SenateBill,
  senateFormFields,
  senateList,
} from './parsers';
import { NeedsRelay, type Reader } from './reader';

export type ScanContext = {
  read: Reader;
  today: string;
  toDate: (date: Date) => string;
  // Null when the database's credentials are not set.
  monitor: ((since: string) => Promise<NewsItem[]>) | null;
};

export type SourceResult = {
  // Every item the source parsed, before the date window.
  items: NewsItem[];
  read: number;
  note?: string;
};

export type SourceReport = {
  source: SourceId;
  status: 'ok' | 'failed' | 'skipped';
  read: number;
  inWindow: number;
  note?: string;
};

export class Skipped extends Error {}

class LayoutChanged extends Error {
  constructor(what: string) {
    super(`${what} gave no items; its layout may have changed.`);
  }
}

const maxConsultationPages = 40;

async function mmuncii(context: ScanContext): Promise<SourceResult> {
  const start = windowStart(context.today);
  const items: NewsItem[] = [];
  for (let page = 1; page <= 3; page++) {
    const listed = parseMmuncii(
      await context.read(page === 1 ? mmunciiListing : `${mmunciiListing}?_page=${page}`)
    );
    if (listed.length === 0 && page === 1) throw new LayoutChanged('The consultations page');
    items.push(...listed);
    if (listed.length === 0 || listed.some((item) => item.date < start)) break;
  }
  const missing: string[] = [];
  const recent = items.filter((each) => inWindow(each.date, context.today));
  for (const item of recent.slice(0, maxConsultationPages)) {
    try {
      item.documents = documentsOn(await context.read(item.url), item.url);
    } catch {
      missing.push(item.url);
    }
  }
  return {
    items,
    read: items.length,
    note: missing.length > 0 ? `${missing.length} page(s) not read for their documents` : undefined,
  };
}

// Searched by the number in the bill's title, which avoids the two spellings of ș and ț.
export const senateQueries = ['319/2006', '307/2006', '1425/2006', 'incendiilor'];

async function senateSearch(read: Reader, query: string) {
  const fields = senateFormFields(await read(senateList));
  const body = new URLSearchParams({
    ...fields,
    __EVENTTARGET: 'ctl00$B_Center$Lista$btnCauta2',
    ctl00$B_Center$Lista$txtTitlu: query,
    ctl00$B_Center$Lista$ddAni: '',
    ctl00$B_Center$Lista$chkFaraPaginare: 'on',
  });
  return parseSenateSearch(
    await read(senateList, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    })
  );
}

async function senate(context: ScanContext): Promise<SourceResult> {
  const year = Number(context.today.slice(0, 4));
  const bills = new Map<string, SenateBill>();
  for (const query of senateQueries) {
    for (const bill of await senateSearch(context.read, query)) bills.set(bill.number, bill);
  }
  if (bills.size === 0) throw new LayoutChanged('The Senate search');
  const items: NewsItem[] = [];
  for (const bill of bills.values()) {
    if (bill.year < year - 1 || !touchesWatchedLaw(bill.title)) continue;
    const page = await context.read(bill.url);
    const { latest, stage } = parseSenateBill(page, context.today);
    if (!latest) continue;
    items.push({
      source: 'senate',
      title: bill.title,
      url: bill.url,
      date: latest.date,
      excerpt:
        `${bill.number}; stadiu: ${stage ?? bill.stage}; ultima acțiune: ${latest.action}`.slice(
          0,
          400
        ),
      documents: documentsOn(page, bill.url),
      official: bill.url,
    });
  }
  return {
    items,
    read: bills.size,
    note: `${items.length} bill(s) of ${year - 1}–${year} on the watched laws`,
  };
}

async function chamber(context: ScanContext): Promise<SourceResult> {
  const year = Number(context.today.slice(0, 4));
  const all: NewsItem[] = [];
  for (const each of [year, year - 1]) {
    all.push(...parseChamberList(await context.read(chamberYearList(each))));
  }
  if (all.length === 0) throw new LayoutChanged(`The Chamber's ${year} and ${year - 1} lists`);
  const items = all.filter((item) => touchesWatchedLaw(item.title));
  return { items, read: all.length, note: `${items.length} bill(s) on the watched laws` };
}

async function inspectiaMuncii(context: ScanContext): Promise<SourceResult> {
  const items = parseInspectiaMuncii(await context.read(inspectiaMunciiMedia));
  if (items.length === 0) throw new LayoutChanged('The press releases page');
  return { items, read: items.length };
}

// The inspectorates whose sites share the /ro/articole/ page (checked 2 December 2026). Of the
// other thirteen, eight moved to inspectiamuncii.ro/web/itm-*, four answer 404 there and Mehedinți
// gave no answer over https; they are left out.
export const itmSites: Record<string, string> = {
  alba: 'Alba',
  arad: 'Arad',
  arges: 'Argeș',
  bihor: 'Bihor',
  bistrita: 'Bistrița-Năsăud',
  botosani: 'Botoșani',
  brasov: 'Brașov',
  bucuresti: 'București',
  buzau: 'Buzău',
  calarasi: 'Călărași',
  caras: 'Caraș-Severin',
  cluj: 'Cluj',
  constanta: 'Constanța',
  covasna: 'Covasna',
  dambovita: 'Dâmbovița',
  giurgiu: 'Giurgiu',
  gorj: 'Gorj',
  harghita: 'Harghita',
  hunedoara: 'Hunedoara',
  iasi: 'Iași',
  mures: 'Mureș',
  neamt: 'Neamț',
  prahova: 'Prahova',
  salaj: 'Sălaj',
  satumare: 'Satu Mare',
  suceava: 'Suceava',
  timis: 'Timiș',
  tulcea: 'Tulcea',
  vrancea: 'Vrancea',
};

async function inBatches<T, R>(values: T[], size: number, run: (value: T) => Promise<R>) {
  const results: R[] = [];
  for (let index = 0; index < values.length; index += size) {
    results.push(...(await Promise.all(values.slice(index, index + size).map(run))));
  }
  return results;
}

async function itm(context: ScanContext): Promise<SourceResult> {
  const results = await inBatches(Object.entries(itmSites), 6, async ([slug, county]) => {
    const origin = `https://www.itm${slug}.ro`;
    try {
      const html = await context.read(`${origin}/ro/articole/`);
      return { county, items: parseItmArticles(html, origin, `ITM ${county}`) };
    } catch {
      return { county, items: null };
    }
  });
  const failed = results.filter((each) => each.items === null).map((each) => each.county);
  if (failed.length === results.length) throw new Error('No inspectorate site answered.');
  const items = results.flatMap((each) => each.items ?? []);
  if (items.length === 0) throw new LayoutChanged('Every inspectorate articles page');
  return {
    items,
    read: items.length,
    note:
      failed.length > 0
        ? `${failed.length} of ${results.length} sites failed: ${failed.join(', ')}`
        : undefined,
  };
}

async function igsu(context: ScanContext): Promise<SourceResult> {
  const items = parseIgsu(await context.read(igsuPressReleases));
  if (items.length === 0) throw new LayoutChanged('The press releases page');
  return { items, read: items.length };
}

export const googleNewsQueries = [
  '"Inspecția Muncii"',
  'ITM digitalizare',
  '"servicii externe" SSM',
  'securitate și sănătate în muncă lege',
  '"securitatea și sănătatea în muncă"',
  'IGSU aviz',
];

// when:8d asks Google for the window itself: a plain search returns its 100 most relevant
// articles, and on 2 December 2026 none of the 100 for „Inspecția Muncii” was a week old.
export const googleNewsUrl = (query: string) =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:8d`)}&hl=ro&gl=RO&ceid=RO:ro`;

// It writes in Romanian about Vietnam's own labour-safety law and names no country, so the
// classifier took that law for Romania's. Excluding it in the search (-site:) makes Google drop the
// eight-day window.
const foreignPublishers = new Set(['Vietnam.vn']);

async function googleNews(context: ScanContext): Promise<SourceResult> {
  const items: NewsItem[] = [];
  const failed: string[] = [];
  for (const query of googleNewsQueries) {
    try {
      items.push(...parseGoogleNews(await context.read(googleNewsUrl(query)), context.toDate));
    } catch {
      failed.push(query);
    }
  }
  if (failed.length === googleNewsQueries.length) throw new Error('No search answered.');
  if (items.length === 0) throw new LayoutChanged('Every news search');
  return {
    items: items.filter((item) => !foreignPublishers.has(item.from ?? '')),
    read: items.length,
    note: failed.length > 0 ? `searches that failed: ${failed.join(', ')}` : undefined,
  };
}

async function monitor(context: ScanContext): Promise<SourceResult> {
  if (!context.monitor) throw new Skipped('SUPABASE_URL and SUPABASE_SECRET_KEY are not set');
  const since = new Date(Date.parse(`${windowStart(context.today)}T00:00:00Z`) - 86_400_000);
  const items = await context.monitor(since.toISOString());
  return { items, read: items.length };
}

// In the order of trust (ADR 047): of two items on the same news, the first one is kept.
export const sources: [SourceId, (context: ScanContext) => Promise<SourceResult>][] = [
  ['monitor', monitor],
  ['mmuncii', mmuncii],
  ['senate', senate],
  ['chamber', chamber],
  ['inspectia-muncii', inspectiaMuncii],
  ['itm', itm],
  ['igsu', igsu],
  ['google-news', googleNews],
];

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function scanSources(
  context: ScanContext,
  log: (line: string) => void = () => {},
  list = sources
) {
  const outcomes = await Promise.all(
    list.map(async ([source, run]) => {
      try {
        return { source, result: await run(context) };
      } catch (error) {
        return { source, error };
      }
    })
  );
  const items: NewsItem[] = [];
  const reports: SourceReport[] = [];
  for (const outcome of outcomes) {
    const name = sourceNames[outcome.source];
    if ('error' in outcome) {
      const skipped = outcome.error instanceof Skipped || outcome.error instanceof NeedsRelay;
      reports.push({
        source: outcome.source,
        status: skipped ? 'skipped' : 'failed',
        read: 0,
        inWindow: 0,
        note: reason(outcome.error),
      });
      log(`${name}: ${skipped ? 'skipped' : 'failed'}: ${reason(outcome.error)}`);
      continue;
    }
    const recent = outcome.result.items.filter((item) => inWindow(item.date, context.today));
    items.push(...recent);
    reports.push({
      source: outcome.source,
      status: 'ok',
      read: outcome.result.read,
      inWindow: recent.length,
      note: outcome.result.note,
    });
    log(
      `${name}: ${outcome.result.read} read, ${recent.length} in the window${outcome.result.note ? ` (${outcome.result.note})` : ''}.`
    );
  }
  return { items, reports };
}
