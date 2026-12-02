import type { LegislationClient } from '@ssm-usor/legislation-check';
import {
  storedAmendedUnitsSchema,
  storedAmendingActsSchema,
} from '@ssm-usor/legislation-check/stored';

import type { NewsItem } from './items';

export type MonitorRow = {
  id: string;
  consolidated_on: string;
  seen_at: string;
  outcome: string | null;
  resolution: string;
  resolved_at: string | null;
  amending_acts: unknown;
  amended_units: unknown;
  act: { name: string; portal_id: number | null } | null;
};

const portalPage = (portalId: number) =>
  `https://legislatie.just.ro/Public/DetaliiDocument/${portalId}`;

export async function readMonitorChanges(db: LegislationClient, since: string) {
  const { data, error } = await db
    .from('legal_changes')
    .select(
      'id, consolidated_on, seen_at, outcome, resolution, resolved_at, amending_acts, amended_units, act:legal_acts(name, portal_id)'
    )
    .gte('seen_at', since)
    .order('seen_at', { ascending: true });
  if (error) throw new Error(`Could not read the legal changes: ${error.message}`);
  return data as MonitorRow[];
}

const outcomes: Record<string, string> = {
  no_impact: 'nu atinge citatele din documente',
  quote_differs: 'schimbă textul citat în documente',
  needs_review: 'trebuie citită de mână',
};

// Registering a template version inserts the forms an environment never saw, so the database holds
// them though the monitor found nothing; that insert stamps seen_at and resolved_at with one now().
const registeredOnly = (row: MonitorRow) =>
  row.resolution === 'template_version' && row.resolved_at === row.seen_at;

export function monitorItems(rows: MonitorRow[], toDate: (date: Date) => string): NewsItem[] {
  return rows
    .filter((row) => !registeredOnly(row))
    .map((row) => {
      const amending = storedAmendingActsSchema.parse(row.amending_acts);
      const units = [
        ...new Set(storedAmendedUnitsSchema.parse(row.amended_units).map((u) => u.unit)),
      ];
      const name = row.act?.name ?? 'Un act urmărit';
      const actPage = row.act?.portal_id ? portalPage(row.act.portal_id) : null;
      const amendingPage = amending.find((act) => act.portalId)?.portalId;
      const details = [
        amending.length > 0 ? `modificat de ${amending.map((act) => act.name).join('; ')}` : null,
        units.length > 0
          ? `unități: ${units.slice(0, 8).join(', ')}${units.length > 8 ? ` și încă ${units.length - 8}` : ''}`
          : null,
        row.outcome ? (outcomes[row.outcome] ?? row.outcome) : null,
      ].filter(Boolean);
      const url = actPage ?? `https://legislatie.just.ro/#${row.id}`;
      return {
        source: 'monitor',
        title: `${name}: formă consolidată din ${row.consolidated_on}`,
        url,
        date: toDate(new Date(row.seen_at)),
        excerpt: details.join('; ') || undefined,
        official: amendingPage ? portalPage(amendingPage) : (actPage ?? undefined),
      };
    });
}
