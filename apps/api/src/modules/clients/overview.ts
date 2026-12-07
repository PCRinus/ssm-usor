import type { RouteHandler } from '@hono/zod-openapi';
import {
  type ClientOverview,
  type DocumentReadinessResponse,
  isOpenLibraryPartStatus,
  libraryPartDays,
  type MissingDataPlace,
  missingDataPlaces,
  missingDataRows,
  type ServiceContractState,
} from '@ssm-usor/contracts';

import {
  clientIsLeadError,
  createDataClient,
  type DataClient,
  fromDatabaseError,
} from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { romanianDay } from '../../lib/romanian';
import { loadDocumentReadiness } from '../documents/readiness';
import { countDocumentsBehind } from '../documents/regeneration';
import { expiresAtOf } from '../imports/import-queries';
import { libraryPartExpiry } from '../imports/library';
import { loadRiskZones } from '../risk-zones/zones';
import { loadWorkAccidentOverview } from '../work-accidents/cases';
import { clientNotFound } from './lookup';
import { toClientWork, workColumns, type WorkRow } from './records';
import type { getClientOverviewRoute } from './routes';

type OverviewRow = Partial<WorkRow> & {
  stage: 'lead' | 'client';
  current_employee_count: number | null;
  contract_ending_within_60_days: boolean | null;
  archived_at: string | null;
};

async function readClientRow(db: DataClient, clientId: string) {
  const { data, error } = await db
    .from('client_list')
    .select(
      `stage, current_employee_count, contract_ending_within_60_days, archived_at, ${workColumns}`
    )
    .eq('id', clientId)
    .maybeSingle<OverviewRow>();
  if (error) throw fromDatabaseError(error, 'client overview');
  if (!data) throw clientNotFound();
  return data;
}

function missingDataCounts(readiness: readonly DocumentReadinessResponse[]) {
  const rows = new Map(
    readiness.flatMap((set) => missingDataRows(set).map((row) => [row.key, row.place] as const))
  );
  const counts = Object.fromEntries(missingDataPlaces.map((place) => [place, 0])) as Record<
    MissingDataPlace,
    number
  >;
  for (const place of rows.values()) counts[place] += 1;
  return counts;
}

async function lastTrainingHeldOn(db: DataClient, clientId: string) {
  const { data, error } = await db
    .from('trainings')
    .select('held_on')
    .eq('client_id', clientId)
    .order('held_on', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'last training held');
  return data?.held_on ?? null;
}

async function fireChecks(
  db: DataClient,
  clientId: string,
  today: string
): Promise<ClientOverview['fireChecks']> {
  const [workplaces, equipment, installations] = await Promise.all([
    db
      .from('client_workplaces')
      .select('id, name')
      .eq('client_id', clientId)
      .eq('office_has_activity', true)
      .is('archived_at', null),
    db
      .from('fire_equipment')
      .select('workplace_id, next_service_on')
      .eq('client_id', clientId)
      .not('next_service_on', 'is', null),
    db
      .from('fire_installations')
      .select('workplace_id, next_check_on')
      .eq('client_id', clientId)
      .not('next_check_on', 'is', null),
  ]);
  if (workplaces.error) throw fromDatabaseError(workplaces.error, 'workplaces with activity');
  if (equipment.error) throw fromDatabaseError(equipment.error, 'fire equipment checks');
  if (installations.error) {
    throw fromDatabaseError(installations.error, 'fire installation checks');
  }
  const names = new Map(workplaces.data.map((workplace) => [workplace.id, workplace.name]));
  const checks = [
    ...equipment.data.map((row) => ({
      kind: 'equipment' as const,
      workplaceId: row.workplace_id,
      on: row.next_service_on!,
    })),
    ...installations.data.map((row) => ({
      kind: 'installation' as const,
      workplaceId: row.workplace_id,
      on: row.next_check_on!,
    })),
  ].filter((check) => names.has(check.workplaceId));
  const overdue = checks
    .filter((check) => check.on < today)
    .sort((a, b) => a.on.localeCompare(b.on));
  const upcoming = checks.filter((check) => check.on >= today).map((check) => check.on);
  const earliest = overdue[0];
  return {
    overdue: earliest
      ? {
          equipmentCount: overdue.filter((check) => check.kind === 'equipment').length,
          installationCount: overdue.filter((check) => check.kind === 'installation').length,
          since: earliest.on,
          workplaceName: names.get(earliest.workplaceId)!,
        }
      : null,
    nextOn: upcoming.length > 0 ? upcoming.sort()[0]! : null,
  };
}

async function pendingSignatureCount(db: DataClient, clientId: string) {
  const { count, error } = await db
    .from('signature_requests')
    .select('id', { count: 'exact', head: true })
    .eq('client_id', clientId)
    .eq('state', 'pending');
  if (error) throw fromDatabaseError(error, 'pending signatures count');
  return count ?? 0;
}

async function fileCount(db: DataClient, clientId: string) {
  const { count, error } = await db
    .from('client_files')
    .select('id', { count: 'exact', head: true })
    .eq('client_id', clientId)
    .is('employee_id', null);
  if (error) throw fromDatabaseError(error, 'client files count');
  return count ?? 0;
}

// The states of lead_list, which reads only leads: sent and signed are about the revision in force.
async function serviceContractState(
  db: DataClient,
  clientId: string
): Promise<ServiceContractState> {
  const { data, error } = await db
    .from('document_revisions')
    .select(
      'status, issued_at, service_contract_sends(sent_at), document_signed_copies(uploaded_at, confirmed_at), client_documents!inner(client_id, type_key)'
    )
    .eq('client_documents.client_id', clientId)
    .is('client_documents.work_accident_case_id', null)
    .eq('client_documents.type_key', 'service_contract')
    .in('status', ['draft', 'issued']);
  if (error) throw fromDatabaseError(error, 'service contract state');
  const issued = data.filter((revision) => revision.status === 'issued');
  const copies = issued.flatMap((revision) => revision.document_signed_copies ?? []);
  if (copies.some((copy) => copy.confirmed_at)) return 'signed';
  if (copies.some((copy) => copy.uploaded_at)) return 'received';
  if (issued.some((revision) => revision.service_contract_sends.length > 0)) return 'sent';
  if (issued.length > 0) return 'issued';
  return data.length > 0 ? 'draft' : 'none';
}

async function waitingImport(db: DataClient, clientId: string): Promise<ClientOverview['import']> {
  const since = new Date(Date.now() - libraryPartDays * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await db
    .from('imports')
    .select(
      'id, status, updated_at, confirmed_at, last_file:import_files(updated_at), import_library_parts(status)'
    )
    .eq('client_id', clientId)
    .eq('kind', 'client')
    .or(`status.eq.ready,and(status.eq.confirmed,confirmed_at.gt.${since})`)
    .order('created_at', { ascending: false })
    .order('updated_at', { referencedTable: 'last_file', ascending: false })
    .limit(1, { referencedTable: 'last_file' });
  if (error) throw fromDatabaseError(error, 'imports waiting for review');
  for (const row of data) {
    const openPartCount = row.import_library_parts.filter((part) =>
      isOpenLibraryPartStatus(part.status)
    ).length;
    if (row.status === 'ready') {
      return { id: row.id, status: 'ready', openPartCount, expiresAt: expiresAtOf(row)! };
    }
    if (row.status === 'confirmed' && openPartCount > 0) {
      return {
        id: row.id,
        status: 'confirmed',
        openPartCount,
        expiresAt: libraryPartExpiry(row.confirmed_at)!,
      };
    }
  }
  return null;
}

export const getClientOverview: RouteHandler<typeof getClientOverviewRoute, ApiEnv> = async (c) => {
  const { clientId } = c.req.valid('param');
  const membership = c.get('membership');
  const owner = membership.role === 'owner';
  const db = createDataClient(c);
  const now = new Date();
  const today = romanianDay(now);
  // All at once: a client the caller cannot see fails the first of them to answer with 404.
  const [
    row,
    ssm,
    su,
    ssmBehind,
    suBehind,
    heldOn,
    signatures,
    checks,
    zones,
    files,
    contract,
    imported,
    workAccidents,
  ] = await Promise.all([
    readClientRow(db, clientId),
    loadDocumentReadiness(db, clientId, membership, 'occupational_safety'),
    loadDocumentReadiness(db, clientId, membership, 'fire_safety'),
    countDocumentsBehind(db, { clientId }, 'occupational_safety'),
    countDocumentsBehind(db, { clientId }, 'fire_safety'),
    lastTrainingHeldOn(db, clientId),
    pendingSignatureCount(db, clientId),
    fireChecks(db, clientId, today),
    loadRiskZones(db, clientId),
    fileCount(db, clientId),
    owner ? serviceContractState(db, clientId) : null,
    waitingImport(db, clientId),
    loadWorkAccidentOverview(db, clientId, now),
  ]);
  if (row.stage === 'lead') throw clientIsLeadError();
  const work = toClientWork(row);
  const setOf = (
    documentation: typeof work.documentation,
    readiness: DocumentReadinessResponse,
    behindCount: number
  ) => ({
    state: documentation.state,
    issuedCount: documentation.issuedCount,
    totalCount: documentation.totalCount,
    missingDataCount: missingDataRows(readiness).length,
    behindCount,
  });
  return c.json(
    {
      overview: {
        currentEmployeeCount: row.current_employee_count ?? 0,
        training: work.training,
        lastTrainingHeldOn: heldOn,
        workAccidents,
        pendingSignatureCount: signatures,
        documentation: {
          occupationalSafety: setOf(work.documentation, ssm, ssmBehind),
          fireSafety: setOf(work.fireSafetyDocumentation, su, suBehind),
        },
        missingData: missingDataCounts([ssm, su]),
        fireChecks: checks,
        // The zones card shows no suggestions once "no zones" is declared or the client is archived.
        riskZoneSuggestionCount:
          zones.state === 'none' || row.archived_at ? 0 : zones.suggestions.length,
        fileCount: files,
        contract:
          contract === null
            ? null
            : { state: contract, endingWithin60Days: row.contract_ending_within_60_days ?? false },
        import: imported,
      } satisfies ClientOverview,
    },
    200
  );
};
