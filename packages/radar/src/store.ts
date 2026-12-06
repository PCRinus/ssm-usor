import { sweepBefore } from './dates';
import type { Locality, Organization, Signal, SignalSource } from './types';

export interface EmployerHeadcount {
  employees: number | null;
  employeesYear: number;
}

export function employerHeadcount(facts: unknown): EmployerHeadcount | null {
  if (!facts || typeof facts !== 'object') return null;
  const { employees, employeesYear } = facts as Record<string, unknown>;
  if (typeof employeesYear !== 'number') return null;
  if (employees !== null && typeof employees !== 'number') return null;
  return { employees, employeesYear };
}

export interface SweepResult {
  signals: number;
  organizations: number;
}

export interface RadarStore {
  organizations(cuis: readonly string[]): Promise<Map<string, Organization>>;
  allOrganizations(): Promise<Organization[]>;
  // Oldest first, for the ANAF refresh.
  staleOrganizations(limit: number): Promise<Organization[]>;
  saveOrganizations(organizations: readonly Organization[]): Promise<void>;
  deleteOrganizations(cuis: readonly string[]): Promise<void>;
  saveSignals(signals: readonly Signal[]): Promise<void>;
  dropUnseenSignals(source: SignalSource, seen: ReadonlySet<string>): Promise<number>;
  employerHeadcounts(cuis: readonly string[]): Promise<Map<string, EmployerHeadcount>>;
  localities(): Promise<Locality[]>;
  saveLocalities(localities: readonly Locality[]): Promise<void>;
  sweep(today: string): Promise<SweepResult>;
}

interface StoredSignal extends Signal {
  firstSeenAt: string;
  lastSeenAt: string;
}

// The dry run's store: the whole run happens, nothing leaves the process.
export function createMemoryStore(now: () => string = () => new Date().toISOString()) {
  const organizations = new Map<string, Organization & { updatedAt: string }>();
  const signals = new Map<string, StoredSignal>();
  const localities = new Map<string, Locality>();
  const signalKey = (signal: Pick<Signal, 'source' | 'sourceRef'>) =>
    `${signal.source}|${signal.sourceRef}`;

  const store: RadarStore & {
    signals(): StoredSignal[];
    organizationList(): Organization[];
  } = {
    async organizations(cuis) {
      const found = new Map<string, Organization>();
      for (const cui of cuis) {
        const organization = organizations.get(cui);
        if (organization) found.set(cui, structuredClone(organization));
      }
      return found;
    },
    async allOrganizations() {
      return [...organizations.values()].map((organization) => structuredClone(organization));
    },
    async staleOrganizations(limit) {
      return [...organizations.values()]
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
        .slice(0, limit)
        .map((organization) => structuredClone(organization));
    },
    async saveOrganizations(rows) {
      for (const row of rows)
        organizations.set(row.cui, { ...structuredClone(row), updatedAt: now() });
    },
    async deleteOrganizations(cuis) {
      const gone = new Set(cuis);
      for (const cui of gone) organizations.delete(cui);
      for (const [key, signal] of signals) if (gone.has(signal.cui)) signals.delete(key);
    },
    async saveSignals(rows) {
      for (const row of rows) {
        if (!organizations.has(row.cui))
          throw new Error(
            `Signal ${row.source} ${row.sourceRef} names CUI ${row.cui}, not stored.`
          );
        const key = signalKey(row);
        const at = now();
        signals.set(key, {
          ...structuredClone(row),
          firstSeenAt: signals.get(key)?.firstSeenAt ?? at,
          lastSeenAt: at,
        });
      }
    },
    async dropUnseenSignals(source, seen) {
      let dropped = 0;
      for (const [key, signal] of signals)
        if (signal.source === source && !seen.has(signal.sourceRef)) {
          signals.delete(key);
          dropped++;
        }
      return dropped;
    },
    async employerHeadcounts(cuis) {
      const wanted = new Set(cuis);
      const found = new Map<string, EmployerHeadcount>();
      for (const signal of signals.values()) {
        if (signal.kind !== 'angajeaza' || !wanted.has(signal.cui)) continue;
        const headcount = employerHeadcount(signal.facts);
        const current = found.get(signal.cui);
        if (headcount && (!current || headcount.employeesYear > current.employeesYear))
          found.set(signal.cui, headcount);
      }
      return found;
    },
    async localities() {
      return [...localities.values()];
    },
    async saveLocalities(rows) {
      for (const row of rows) localities.set(`${row.countyCode}|${row.nameKey}`, row);
    },
    async sweep(today) {
      const before = sweepBefore(today);
      let signalCount = 0;
      for (const [key, signal] of signals)
        if (signal.expiresOn < before) {
          signals.delete(key);
          signalCount++;
        }
      const withSignals = new Set([...signals.values()].map((signal) => signal.cui));
      let organizationCount = 0;
      for (const cui of organizations.keys())
        if (!withSignals.has(cui)) {
          organizations.delete(cui);
          organizationCount++;
        }
      return { signals: signalCount, organizations: organizationCount };
    },
    signals: () => [...signals.values()],
    organizationList: () => [...organizations.values()],
  };
  return store;
}

export type MemoryStore = ReturnType<typeof createMemoryStore>;
