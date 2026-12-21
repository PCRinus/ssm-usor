import type { RouteHandler } from '@hono/zod-openapi';
import {
  type PortalAccidentCase,
  type PortalAccidentDocumentKind,
  printedDate,
  romanianCalendarDay,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { createAdminFileStore } from '../../lib/files';
import {
  createPortalReadClient,
  employeeOfParticipation,
  type Participation,
  participationOf,
} from '../../lib/participant';
import { currentRouteEvidence } from '../work-accidents/cases';
import type {
  getPortalAccidentDocumentLinkRoute,
  listPortalAccidentDocumentsRoute,
} from './accident-document-routes';

type Stored = { bucket: 'statements' | 'documents' | 'client-files'; path: string };
export type PortalOwnAccidentDocument = {
  kind: PortalAccidentDocumentKind;
  id: string;
  caseId: string;
  occurredAt: string;
  file: Stored;
  extension: string;
  statementNumber?: number;
};

type Found = PortalOwnAccidentDocument;

type Revision = {
  id: string;
  status: string;
  pdf_path: string | null;
  issued_at: string | null;
  document_signed_copies: { storage_path: string } | null;
};
type CaseDocument = {
  type_key: string;
  work_accident_victim_id: string | null;
  document_revisions: Revision[];
};
type VictimCase = {
  id: string;
  occurred_at: string;
  suggested_route: string;
  route_override: string | null;
  itm_approval_received_on: string | null;
  itm_followup_at: string | null;
  mine: { id: string; consequence: string; registering_employer_name: string | null }[];
  victims: { id: string }[];
  route_files: {
    id: string;
    replaces_id: string | null;
    purpose: string | null;
    ready_at: string | null;
    deleting_at: string | null;
    report_number: string | null;
    report_received_on: string | null;
    created_at: string;
    storage_path: string | null;
    original_file_name: string;
  }[];
  work_accident_sendings: {
    step: string;
    victim_id: string | null;
    answer: string | null;
    created_at: string;
    work_accident_sending_documents: { revision_id: string }[];
  }[];
  client_documents: CaseDocument[];
};

const pdfOf = (revision: Revision) =>
  revision.document_signed_copies?.storage_path ?? revision.pdf_path;

const issued = (revision: Revision) =>
  revision.issued_at !== null && pdfOf(revision) !== null && revision.status !== 'draft';

const latestIssued = (revisions: Revision[], until?: (revision: Revision) => boolean) =>
  revisions
    .filter((revision) => issued(revision) && (until?.(revision) ?? true))
    .sort((a, b) => b.issued_at!.localeCompare(a.issued_at!))[0];

/**
 * Art. 140 (4): the injured worker gets a copy of their FIAM once the ITM approved it. The copy is
 * the revision the approved sending carried, or failing that the one issued before it was sent.
 */
function approvedFiam(accident: VictimCase, victimId: string) {
  const approval = accident.work_accident_sendings
    .filter((row) => row.step === 'fiam' && row.victim_id === victimId && row.answer === 'approved')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!approval) return null;
  const revisions = accident.client_documents
    .filter(
      (document) =>
        document.type_key === 'work_accident_fiam' && document.work_accident_victim_id === victimId
    )
    .flatMap((document) => document.document_revisions);
  const sent = new Set(approval.work_accident_sending_documents.map((row) => row.revision_id));
  return (
    revisions.find((revision) => sent.has(revision.id) && issued(revision)) ??
    latestIssued(revisions, (revision) => revision.issued_at! <= approval.created_at) ??
    null
  );
}

/**
 * Art. 132 (1): the victim gets the investigation report. It holds every victim's personal and
 * medical details, so the portal shows it only to a sole victim (ADR 050).
 */
function soleVictimReport(accident: VictimCase): Omit<Found, 'caseId' | 'occurredAt'> | null {
  if (accident.victims.length !== 1) return null;
  const route = accident.route_override ?? accident.suggested_route;
  if (route === 'commission') {
    const approvedOn = accident.itm_approval_received_on;
    if (!approvedOn) return null;
    const revisions = accident.client_documents
      .filter((document) => document.type_key === 'accident_investigation_report')
      .flatMap((document) => document.document_revisions);
    const report = latestIssued(
      revisions,
      (revision) => romanianCalendarDay(new Date(revision.issued_at!)) <= approvedOn
    );
    return report
      ? {
          kind: 'investigation_report',
          id: report.id,
          file: { bucket: 'documents', path: pdfOf(report)! },
          extension: 'pdf',
        }
      : null;
  }
  if (route === 'itm') {
    const { itmReport } = currentRouteEvidence(accident);
    const file = accident.route_files.find(({ id }) => id === itmReport?.id);
    if (!file?.storage_path) return null;
    return {
      kind: 'investigation_report',
      id: file.id,
      file: { bucket: 'client-files', path: file.storage_path },
      extension: /\.([^.]+)$/.exec(file.original_file_name)?.[1]?.toLowerCase() ?? 'pdf',
    };
  }
  return null;
}

// Every read filters by the participant's own employee, client and organization: this client
// holds the secret key, so nothing else stands between the worker and other people's cases.
export async function ownAccidentDocuments(
  c: Context<ApiEnv>,
  participation: Participation
): Promise<Found[]> {
  const { clientId, employeeId } = employeeOfParticipation(participation);
  const { organizationId } = participation;
  const db = createPortalReadClient(c);
  const [statements, cases] = await Promise.all([
    db
      .from('work_accident_statements')
      .select(
        'id, signed_pdf_path, typed_copy_path, work_accident_cases!work_accident_statements_case!inner(id, occurred_at, deleting_at)'
      )
      .eq('organization_id', organizationId)
      .eq('client_id', clientId)
      .eq('employee_id', employeeId)
      .eq('state', 'in_dossier')
      .neq('role', 'medical_declaration')
      .is('work_accident_cases.deleting_at', null)
      .order('filed_at')
      .order('id'),
    db
      .from('work_accident_cases')
      .select(
        `id, occurred_at, suggested_route, route_override, itm_approval_received_on, itm_followup_at,
        mine:work_accident_victims!inner(id, consequence, registering_employer_name),
        victims:work_accident_victims(id),
        route_files:work_accident_evidence_files(id, replaces_id, purpose, ready_at, deleting_at,
          report_number, report_received_on, created_at, storage_path, original_file_name),
        work_accident_sendings(step, victim_id, answer, created_at,
          work_accident_sending_documents(revision_id)),
        client_documents!client_documents_work_accident_case(type_key, work_accident_victim_id,
          document_revisions(id, status, pdf_path, issued_at, document_signed_copies(storage_path)))`
      )
      .eq('organization_id', organizationId)
      .eq('client_id', clientId)
      .eq('mine.employee_id', employeeId)
      .is('deleting_at', null)
      .eq('route_files.purpose', 'itm_report')
      .in('client_documents.type_key', ['work_accident_fiam', 'accident_investigation_report']),
  ]);
  if (statements.error) throw fromDatabaseError(statements.error, 'portal accident statements');
  if (cases.error) throw fromDatabaseError(cases.error, 'portal accident cases');

  const found: Found[] = [];
  const statementsByCase = new Map<string, Found[]>();
  for (const row of statements.data) {
    // A paper statement's original is a scan; its certified typed copy is the PDF of it.
    const path = row.signed_pdf_path ?? row.typed_copy_path;
    if (!path) continue;
    const statement: Found = {
      kind: 'statement',
      id: row.id,
      caseId: row.work_accident_cases.id,
      occurredAt: row.work_accident_cases.occurred_at,
      file: { bucket: 'statements', path },
      extension: 'pdf',
    };
    const caseStatements = statementsByCase.get(statement.caseId) ?? [];
    caseStatements.push(statement);
    statementsByCase.set(statement.caseId, caseStatements);
  }
  for (const caseStatements of statementsByCase.values()) {
    found.push(
      ...caseStatements.map((statement, index) =>
        caseStatements.length > 1 ? { ...statement, statementNumber: index + 1 } : statement
      )
    );
  }
  for (const accident of cases.data as unknown as VictimCase[]) {
    const victim = accident.mine[0];
    // After a death the copies go to the family, who have no portal account (ADR 050).
    if (!victim || victim.consequence === 'death') continue;
    const place = { caseId: accident.id, occurredAt: accident.occurred_at };
    const fiam = victim.registering_employer_name ? null : approvedFiam(accident, victim.id);
    if (fiam) {
      found.push({
        ...place,
        kind: 'fiam',
        id: fiam.id,
        file: { bucket: 'documents', path: pdfOf(fiam)! },
        extension: 'pdf',
      });
    }
    const report = soleVictimReport(accident);
    if (report) found.push({ ...place, ...report });
  }
  return found;
}

const kindOrder: Record<PortalAccidentDocumentKind, number> = {
  statement: 0,
  investigation_report: 1,
  fiam: 2,
};

export const listPortalAccidentDocuments: RouteHandler<
  typeof listPortalAccidentDocumentsRoute,
  ApiEnv
> = async (c) => {
  const participation = participationOf(c, c.req.valid('param').participantId);
  if (!participation.employeeId) return c.json({ items: [] }, 200);
  const byCase = new Map<string, PortalAccidentCase>();
  for (const document of await ownAccidentDocuments(c, participation)) {
    const accident = byCase.get(document.caseId) ?? {
      caseId: document.caseId,
      occurredAt: document.occurredAt,
      documents: [],
    };
    const { kind, id, statementNumber } = document;
    accident.documents.push({ kind, id, statementNumber });
    byCase.set(document.caseId, accident);
  }
  const items = [...byCase.values()]
    .map((accident) => ({
      ...accident,
      documents: accident.documents.sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind]),
    }))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  return c.json({ items }, 200);
};

const fileTitles: Record<PortalAccidentDocumentKind, string> = {
  statement: 'Declarația ta',
  fiam: 'FIAM',
  investigation_report: 'Procesul-verbal de cercetare',
};

export function accidentDocumentFileName(document: PortalOwnAccidentDocument) {
  const day = printedDate(romanianCalendarDay(new Date(document.occurredAt)));
  const title = fileTitles[document.kind];
  const numberedTitle = document.statementNumber ? `${title} ${document.statementNumber}` : title;
  return `${numberedTitle} - evenimentul din ${day}.${document.extension}`;
}

export const getPortalAccidentDocumentLink: RouteHandler<
  typeof getPortalAccidentDocumentLinkRoute,
  ApiEnv
> = async (c) => {
  const { participantId, documentId } = c.req.valid('param');
  const participation = participationOf(c, participantId);
  const document = participation.employeeId
    ? (await ownAccidentDocuments(c, participation)).find(({ id }) => id === documentId)
    : undefined;
  if (!document) throw new ApiError('not_found', 'This document is not yours to download.');
  const fileName = accidentDocumentFileName(document);
  const expiresInSeconds = 600;
  const files = createAdminFileStore(c);
  const { bucket, path } = document.file;
  const url =
    bucket === 'statements'
      ? await files.statementObjectLink(path, fileName, expiresInSeconds)
      : bucket === 'documents'
        ? await files.documentLink(path, expiresInSeconds)
        : await files.clientFileDownloadLink(path, fileName, expiresInSeconds);
  return c.json({ url, fileName, expiresInSeconds }, 200);
};
