import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

import { fetchAnofmCounties, fetchAnofmOffers, offerSignal } from './anofm';
import {
  balanceSheetEditions,
  type CkanResource,
  datasetPage,
  fileName,
  findResource,
  isPurchaseResource,
  newestFirmSnapshot,
  packageSearch,
  packageShow,
} from './ckan';
import { applyPlaces, applyUnitEmails } from './contacts';
import { addDays, addMonths } from './dates';
import { jsonLines, runDuckDb, xlsxToJsonLines } from './duckdb';
import { addEmployerFacts, createBalanceSheetLookup, type EmployerReport } from './employers';
import type { HttpClient } from './http';
import { readUnitRow, type UnitContact, unitContactIndex } from './institutii';
import { employeesColumn, growthSignals, type Headcounts, readHeadcounts } from './mf';
import { localityKey } from './names';
import { odsRows } from './ods';
import { isNewFirm, newFirmDays, newFirmSignal, onrcDetails, scanOnrc } from './onrc';
import { indexLocalities } from './organizations';
import {
  latestRelease,
  localitiesFromDivisions,
  matchPlaces,
  overtureBucket,
  overtureSql,
  type Place,
  readPlace,
} from './overture';
import { type Candidate, ingest, refreshFromAnaf, type RunContext } from './pipeline';
import { purchaseColumns, purchaseSignal, type SpreadsheetRow } from './seap';
import type { HiringFacts, Signal } from './types';

export const sourceNames = [
  'anofm',
  'anaf',
  'overture',
  'onrc',
  'mf',
  'seap',
  'institutii',
] as const;
export type SourceName = (typeof sourceNames)[number];

export interface SourceDeps {
  http: HttpClient;
  cacheDir: string;
  // A trial run's cap on the signals a source passes on.
  limit: number | null;
  anafRefreshLimit: number;
  balanceSheetLimit: number;
  onrcFile: string | null;
}

export type Report = Record<string, unknown>;

const capped = <T>(items: T[], limit: number | null) =>
  limit === null ? items : items.slice(0, limit);

function count<K extends string>(into: Partial<Record<K, number>>, key: K) {
  into[key] = (into[key] ?? 0) + 1;
}

async function download(
  deps: SourceDeps,
  source: string,
  resource: CkanResource,
  log: RunContext['log']
) {
  const path = join(deps.cacheDir, source, `${resource.id}-${fileName(resource)}`);
  const result = await deps.http.download(resource.url, path);
  log(
    `${source}: ${fileName(resource)} ${result.cached ? 'from the cache' : 'downloaded'} (${Math.round(result.bytes / 1e6)} MB)`
  );
  return path;
}

export async function runAnofm(context: RunContext, deps: SourceDeps): Promise<Report> {
  const counties = await fetchAnofmCounties(deps.http);
  const read = await fetchAnofmOffers(deps.http, { log: context.log });
  const localities = indexLocalities(await context.store.localities());
  const skipped: Partial<Record<string, number>> = {};
  const signals: Signal[] = [];
  const candidates = new Map<string, Candidate>();
  for (const offer of read.offers) {
    const outcome = offerSignal(offer, counties, context.today);
    if ('skipped' in outcome) {
      count(skipped, outcome.skipped);
      continue;
    }
    const facts = outcome.signal.facts as HiringFacts;
    const known =
      facts.workCountyCode && facts.workLocality
        ? localities.get(`${facts.workCountyCode}|${localityKey(facts.workLocality)}`)
        : undefined;
    signals.push(
      known ? { ...outcome.signal, facts: { ...facts, workLocality: known.name } } : outcome.signal
    );
    candidates.set(outcome.signal.cui, { name: outcome.employerName });
  }
  const kept = capped(signals, deps.limit);
  let employers: EmployerReport | null = null;
  const ingested = await ingest(context, kept, candidates, localities, async (ready, known) => {
    const added = await addEmployerFacts(
      context,
      ready,
      known,
      createBalanceSheetLookup(deps.http),
      deps.balanceSheetLimit
    );
    employers = added.report;
    return added.signals;
  });
  // An offer missing from a complete read has closed; after a partial one nothing is dropped.
  const closed =
    read.complete && deps.limit === null
      ? await context.store.dropUnseenSignals(
          'anofm',
          new Set(read.offers.map((offer) => String(offer.id)))
        )
      : null;
  return {
    offersListed: read.total,
    offersRead: read.offers.length,
    unreadable: read.unreadable,
    complete: read.complete,
    skipped,
    employers: new Set(kept.map((signal) => signal.cui)).size,
    ...ingested,
    employerFacts: employers,
    closedOffersDropped: closed,
  };
}

export async function scanOnrcCandidates(path: string, cuis: ReadonlySet<string>) {
  const candidates = new Map<string, Candidate>();
  await scanOnrc(path, (firm) => {
    if (!cuis.has(firm.cui)) return;
    candidates.set(firm.cui, {
      name: firm.name,
      details: onrcDetails(firm, null),
      website: firm.website,
    });
  });
  return candidates;
}

export async function runOnrc(context: RunContext, deps: SourceDeps): Promise<Report> {
  const snapshot = newestFirmSnapshot(await packageSearch(deps.http, 'firme', 20));
  if (!snapshot) throw new Error('data.gov.ro lists no ONRC firms snapshot.');
  const resource = findResource(snapshot, /^od_firme\.csv$/u)!;
  const path = await download(deps, 'onrc', resource, context.log);
  deps.onrcFile = path;
  const signals = new Map<string, Signal>();
  const candidates = new Map<string, Candidate>();
  const forms: Partial<Record<string, number>> = {};
  let soleTraders = 0;
  const scanned = await scanOnrc(path, (firm) => {
    if (!isNewFirm(firm, context.today)) {
      if (firm.registeredOn && firm.registeredOn >= addDays(context.today, -newFirmDays))
        soleTraders++;
      return;
    }
    count(forms, firm.legalForm ?? 'none');
    const signal = newFirmSignal(firm, datasetPage(snapshot.name));
    // One upsert batch may not hold the same key twice.
    signals.set(signal.sourceRef, signal);
    candidates.set(firm.cui, {
      name: firm.name,
      details: onrcDetails(firm, null),
      website: firm.website,
    });
  });
  const kept = capped([...signals.values()], deps.limit);
  return {
    snapshot: snapshot.name,
    rows: scanned.rows,
    unreadable: scanned.unreadable,
    newFirms: signals.size,
    newFirmsByForm: forms,
    newSoleTradersLeftOut: soleTraders,
    ...(await ingest(context, kept, candidates)),
  };
}

export async function runMf(context: RunContext, deps: SourceDeps): Promise<Report> {
  const editions = balanceSheetEditions(await packageSearch(deps.http, 'situatii financiare', 50));
  const years = [...editions.keys()].filter((year) => editions.has(year - 1)).sort();
  const yearTo = years.at(-1);
  if (!yearTo) throw new Error('data.gov.ro lists no two consecutive years of balance sheets.');
  const yearFrom = yearTo - 1;

  async function headcounts(year: number) {
    const edition = editions.get(year)!;
    const counts: Headcounts = { employees: new Map(), rows: 0, blanks: 0 };
    for (const kind of ['bl_bs_sl', 'uu']) {
      const data = findResource(edition, new RegExp(`^web_${kind}_an${year}\\.txt$`, 'u'));
      const dictionary = findResource(edition, new RegExp(`^web_${kind}_an${year}\\.csv$`, 'u'));
      if (!data || !dictionary) {
        context.log(`mf: ${edition.name} has no ${kind} file; read without it.`);
        continue;
      }
      const column = employeesColumn(
        readFileSync(await download(deps, 'mf', dictionary, context.log), 'latin1')
      );
      await readHeadcounts(await download(deps, 'mf', data, context.log), column, counts);
    }
    return counts;
  }

  const before = await headcounts(yearFrom);
  const after = await headcounts(yearTo);
  const latest = editions.get(yearTo)!;
  const signals = growthSignals(
    before.employees,
    after.employees,
    { from: yearFrom, to: yearTo },
    { on: latest.metadata_created.slice(0, 10), url: datasetPage(latest.name) }
  );
  const kept = capped(signals, deps.limit);
  const candidates = deps.onrcFile
    ? await scanOnrcCandidates(deps.onrcFile, new Set(kept.map((signal) => signal.cui)))
    : new Map<string, Candidate>();
  return {
    years: `${yearFrom} → ${yearTo}`,
    editions: [editions.get(yearFrom)!.name, latest.name],
    rows: { [yearFrom]: before.rows, [yearTo]: after.rows },
    blankHeadcounts: { [yearFrom]: before.blanks, [yearTo]: after.blanks },
    grew: signals.length,
    grewFromNone: signals.filter((signal) => signal.strength === 2).length,
    ...(await ingest(context, kept, candidates)),
  };
}

async function* spreadsheetRows(path: string): AsyncGenerator<SpreadsheetRow> {
  if (/\.ods$/iu.test(path)) {
    yield* odsRows(path);
    return;
  }
  const lines = `${path}.jsonl`;
  if (!existsSync(lines)) {
    await xlsxToJsonLines(path, `${lines}.partial`);
    renameSync(`${lines}.partial`, lines);
  }
  yield* jsonLines<SpreadsheetRow>(lines);
}

export async function runSeap(context: RunContext, deps: SourceDeps): Promise<Report> {
  const from = addMonths(context.today, -12);
  const years = [...new Set([Number(from.slice(0, 4)), Number(context.today.slice(0, 4))])];
  const files: Report[] = [];
  const signals = new Map<string, Signal>();
  const candidates = new Map<string, Candidate>();
  const skipped: Partial<Record<string, number>> = {};
  for (const year of years) {
    let dataset;
    try {
      dataset = await packageShow(deps.http, `achizitii-publice-${year}`);
    } catch (error) {
      context.log(
        `seap: no dataset for ${year} (${error instanceof Error ? error.message : error})`
      );
      continue;
    }
    for (const resource of dataset.resources.filter(isPurchaseResource)) {
      const name = fileName(resource);
      if (!/\.(?:xlsx|ods)$/iu.test(name)) {
        files.push({ file: name, read: false, reason: 'format not read (xls)' });
        continue;
      }
      const path = await download(deps, 'seap', resource, context.log);
      let columns: ReturnType<typeof purchaseColumns> | undefined;
      let rows = 0;
      let matched = 0;
      for await (const row of spreadsheetRows(path)) {
        columns ??= purchaseColumns(Object.keys(row));
        if (!columns) break;
        rows++;
        const outcome = purchaseSignal(row, columns, context.today, datasetPage(dataset.name));
        if ('skipped' in outcome) {
          count(skipped, outcome.skipped);
          continue;
        }
        matched++;
        signals.set(outcome.signal.sourceRef, outcome.signal);
        candidates.set(outcome.signal.cui, { name: outcome.buyerName });
      }
      files.push(
        columns
          ? { file: name, rows, ssmOrSu: matched }
          : { file: name, read: false, reason: 'not a purchase list' }
      );
    }
  }
  const kept = capped([...signals.values()], deps.limit);
  if (deps.onrcFile) {
    const fromOnrc = await scanOnrcCandidates(
      deps.onrcFile,
      new Set(kept.map((signal) => signal.cui))
    );
    for (const [cui, candidate] of fromOnrc) candidates.set(cui, candidate);
  }
  return {
    files,
    purchases: signals.size,
    buyers: new Set(kept.map((signal) => signal.cui)).size,
    byDomain: {
      ssm: kept.filter((signal) => 'domain' in signal.facts && signal.facts.domain === 'ssm')
        .length,
      su: kept.filter((signal) => 'domain' in signal.facts && signal.facts.domain === 'su').length,
    },
    skipped,
    ...(await ingest(context, kept, candidates)),
  };
}

export const runAnafRefresh = async (context: RunContext, deps: SourceDeps): Promise<Report> => ({
  ...(await refreshFromAnaf(context, deps.anafRefreshLimit)),
});

export async function runInstitutii(context: RunContext, deps: SourceDeps): Promise<Report> {
  const dataset = await packageShow(
    deps.http,
    'acces-la-informatii-date-de-contact-institutii-publice'
  );
  const resource = findResource(dataset, /\.xlsx$/u);
  if (!resource) throw new Error('The public institutions dataset has no workbook.');
  const path = await download(deps, 'institutii', resource, context.log);
  const contacts: UnitContact[] = [];
  let rows = 0;
  for await (const row of spreadsheetRows(path)) {
    rows++;
    const contact = readUnitRow(row);
    if (contact) contacts.push(contact);
  }
  const index = unitContactIndex(contacts);
  const organizations = await context.store.allOrganizations();
  const applied = applyUnitEmails(organizations, index);
  await context.store.saveOrganizations(applied.changed);
  return {
    licence: dataset.license_id,
    rows,
    unitsWithEmail: [...index.values()].filter(Boolean).length,
    organizations: organizations.length,
    publicBodies: organizations.filter(
      (organization) => organization.legalForm === 'institutie_publica'
    ).length,
    matched: applied.matched,
    changed: applied.changed.length,
  };
}

export interface OvertureExtract {
  release: string;
  places: string;
}

export async function runOvertureLocalities(
  context: RunContext,
  deps: SourceDeps
): Promise<{ extract: OvertureExtract; report: Report }> {
  const listing = await fetch(`${overtureBucket}/?list-type=2&prefix=release/&delimiter=/`).then(
    (response) => {
      if (!response.ok) throw new Error(`Listing Overture's releases: HTTP ${response.status}`);
      return response.text();
    }
  );
  const release = latestRelease(listing);
  const dir = join(deps.cacheDir, 'overture', release);
  const places = join(dir, 'places.jsonl');
  const localitiesFile = join(dir, 'localities.jsonl');
  if (!existsSync(places) || !existsSync(localitiesFile)) {
    mkdirSync(dir, { recursive: true });
    context.log(`overture: extracting Romania from release ${release}`);
    await runDuckDb(overtureSql(release, `${places}.partial`, `${localitiesFile}.partial`));
    renameSync(`${localitiesFile}.partial`, localitiesFile);
    renameSync(`${places}.partial`, places);
  } else context.log(`overture: release ${release} from the cache`);
  const rows: unknown[] = [];
  for await (const row of jsonLines(localitiesFile)) rows.push(row);
  const { localities, collisions } = localitiesFromDivisions(rows);
  await context.store.saveLocalities(localities);
  return {
    extract: { release, places },
    report: {
      release,
      localityPoints: rows.length,
      localities: localities.length,
      sameNameInCounty: collisions,
    },
  };
}

export async function runOverturePlaces(
  context: RunContext,
  extract: OvertureExtract
): Promise<Report> {
  const places: Place[] = [];
  let rows = 0;
  for await (const row of jsonLines(extract.places)) {
    rows++;
    const place = readPlace(row);
    if (place) places.push(place);
  }
  const organizations = await context.store.allOrganizations();
  const { matches, ambiguous } = matchPlaces(organizations, places);
  const localities = indexLocalities(await context.store.localities());
  const applied = applyPlaces(organizations, matches, localities);
  await context.store.saveOrganizations(applied.changed);
  const share = (value: number) =>
    organizations.length ? `${((100 * value) / organizations.length).toFixed(1)} %` : '–';
  return {
    places: rows,
    placesUsable: places.length,
    placesWithPhone: places.filter((place) => place.phone).length,
    organizations: organizations.length,
    matched: applied.counts.matched,
    matchedShare: share(applied.counts.matched),
    leftAmbiguous: ambiguous,
    withOverturePhone: applied.counts.phone,
    withOvertureEmail: applied.counts.email,
    withOvertureWebsite: applied.counts.website,
    positions: {
      exact: applied.counts.exact,
      locality: applied.counts.locality,
      none: applied.counts.none,
    },
    changed: applied.changed.length,
  };
}
