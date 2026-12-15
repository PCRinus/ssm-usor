import type { AnafLookup } from './anaf';
import { type Exclusion, isSoleTraderName } from './legal-forms';
import {
  approximatePosition,
  indexLocalities,
  knownLocality,
  type LocalityIndex,
  mergeContact,
  organizationProblem,
  withDetails,
  withdrawContact,
} from './organizations';
import type { RadarStore } from './store';
import type { NewFirmFacts, Organization, OrganizationDetails, Signal } from './types';

export interface RunContext {
  store: RadarStore;
  anaf: AnafLookup;
  today: string;
  log: (line: string) => void;
}

// What a source knows of an organisation besides its CUI: the name it wrote, and, from the trade
// register's own file, its seat and website.
export interface Candidate {
  name: string;
  details?: OrganizationDetails | null;
  website?: string | null;
}

export interface IngestReport {
  signalsRead: number;
  signalsSaved: number;
  organizationsKnown: number;
  organizationsAdded: number;
  excluded: Record<Exclusion | 'unresolved' | 'invalid', number>;
}

const sameOrganization = (a: Organization, b: Organization) =>
  JSON.stringify(a) === JSON.stringify(b);

// A signal is stored only with its organisation, which needs a seat: every CUI the run has not
// stored before is looked up in ANAF, and sole traders, inactive and struck-off firms are dropped
// with their signals.
export async function ingest(
  context: RunContext,
  signals: readonly Signal[],
  candidates: ReadonlyMap<string, Candidate>,
  localities?: LocalityIndex,
  prepare?: (
    signals: Signal[],
    organizations: ReadonlyMap<string, Organization>
  ) => Promise<Signal[]>
): Promise<IngestReport> {
  const index = localities ?? indexLocalities(await context.store.localities());
  const cuis = [...new Set(signals.map((signal) => signal.cui))];
  const stored = await context.store.organizations(cuis);
  const unknown = cuis.filter((cui) => !stored.has(cui));
  const records = await context.anaf(unknown);
  const excluded: IngestReport['excluded'] = {
    sole_trader: 0,
    inactive: 0,
    struck_off: 0,
    unresolved: 0,
    invalid: 0,
  };
  const keep = new Map<string, Organization>();
  const changed: Organization[] = [];

  for (const cui of cuis) {
    const candidate = candidates.get(cui);
    const known = stored.get(cui);
    if (known) {
      const website = mergeContact(
        'website',
        known.website,
        candidate?.website ? { value: candidate.website, source: 'onrc' } : null
      );
      const updated = { ...known, website };
      keep.set(cui, updated);
      if (!sameOrganization(known, updated)) changed.push(updated);
      continue;
    }
    const record = records.get(cui);
    const exclusion =
      record?.exclusion ?? (candidate && isSoleTraderName(candidate.name) ? 'sole_trader' : null);
    if (exclusion) {
      excluded[exclusion]++;
      continue;
    }
    const base = candidate?.details ?? record?.details;
    if (!record || !base) {
      excluded.unresolved++;
      continue;
    }
    const details = { ...base, caenCode: base.caenCode ?? record.details?.caenCode ?? null };
    const organization = withDetails(null, details);
    organization.phone = record.phone ? { value: record.phone, source: 'anaf' } : null;
    organization.website = candidate?.website ? { value: candidate.website, source: 'onrc' } : null;
    organization.locality = knownLocality(organization.countyCode, organization.locality, index);
    organization.position = approximatePosition(organization, index);
    const problem = organizationProblem(organization);
    if (problem) {
      context.log(`Left out ${cui}: ${problem}.`);
      excluded.invalid++;
      continue;
    }
    keep.set(cui, organization);
    changed.push(organization);
  }

  const kept = signals
    .filter((signal) => keep.has(signal.cui))
    .map((signal) => {
      if (signal.kind !== 'firma_noua') return signal;
      const facts = signal.facts as NewFirmFacts;
      return facts.caenCode
        ? signal
        : { ...signal, facts: { ...facts, caenCode: keep.get(signal.cui)!.caenCode } };
    });
  await context.store.saveOrganizations(changed);
  await context.store.saveSignals(prepare ? await prepare(kept, keep) : kept);
  return {
    signalsRead: signals.length,
    signalsSaved: kept.length,
    organizationsKnown: cuis.length - unknown.length,
    organizationsAdded: changed.filter((organization) => !stored.has(organization.cui)).length,
    excluded,
  };
}

export interface RefreshReport {
  checked: number;
  updated: number;
  removed: Record<Exclusion, number>;
  notFound: number;
}

// A firm struck off or declared inactive since it was stored leaves Radar with its signals.
export async function refreshFromAnaf(context: RunContext, limit: number): Promise<RefreshReport> {
  const stale = await context.store.staleOrganizations(limit);
  const records = await context.anaf(stale.map((organization) => organization.cui));
  const index = indexLocalities(await context.store.localities());
  const report: RefreshReport = {
    checked: stale.length,
    updated: 0,
    removed: { sole_trader: 0, inactive: 0, struck_off: 0 },
    notFound: 0,
  };
  const removed: string[] = [];
  const updated: Organization[] = [];
  for (const organization of stale) {
    const record = records.get(organization.cui);
    if (!record) {
      report.notFound++;
      updated.push(organization);
      continue;
    }
    if (record.exclusion) {
      report.removed[record.exclusion]++;
      removed.push(organization.cui);
      continue;
    }
    const next = record.details ? withDetails(organization, record.details) : { ...organization };
    next.locality = knownLocality(next.countyCode, next.locality, index);
    if (next.locality !== organization.locality || next.countyCode !== organization.countyCode)
      next.position = next.position?.precision === 'exact' ? next.position : null;
    next.position = approximatePosition(next, index);
    next.phone = record.phone
      ? mergeContact('phone', next.phone, { value: record.phone, source: 'anaf' })
      : withdrawContact(next.phone, 'anaf');
    const refreshed = organizationProblem(next) ? { ...organization, phone: next.phone } : next;
    if (!sameOrganization(organization, refreshed)) report.updated++;
    updated.push(refreshed);
  }
  await context.store.deleteOrganizations(removed);
  // Every checked row is saved, so its updated_at moves it to the back of the queue.
  await context.store.saveOrganizations(updated);
  return report;
}
