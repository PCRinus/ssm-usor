import {
  includesExamRequest,
  type MedicalExam,
  type RiskSheetCopyClientReason,
  type RiskSheetCopyRequestReason,
  type RiskSheetCopyWorkerReason,
} from '@ssm-usor/contracts';
import type { PrintedRiskFactorSheets } from '@ssm-usor/document-engine/risk-factor-sheets';
import {
  buildRiskSheetCopies,
  onCurrentForm,
  type RiskSheetCopiesFacts,
} from '@ssm-usor/document-engine/worker-risk-factor-sheets';

import type { Database } from '../../database.types';
import { printedAddress } from '../../lib/address';
import { type DataClient, everyRow, fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import { clientNotFound } from '../clients/lookup';
import { workplaceLabel } from '../documents/risk-assessment';
import { clientHeaderGaps, riskFactorSheetsTypeKey } from '../documents/risk-factor-sheets';

/** The names document 14's template prints, which its revision's snapshot therefore keeps. */
type IssuedSnapshot = RiskSheetCopiesFacts['issued'] & {
  riskFactorSheets: PrintedRiskFactorSheets;
};

const clientColumns =
  'legal_name, legal_representative_name, legal_representative_role, county_code, locality, address_line, contact_phone, caen_code';

export type IssuedSheets = {
  /** As it is today: whoever represents the employer now signs the copy. */
  client: Pick<
    Database['public']['Tables']['clients']['Row'],
    | 'legal_name'
    | 'legal_representative_name'
    | 'legal_representative_role'
    | 'county_code'
    | 'locality'
    | 'address_line'
    | 'contact_phone'
    | 'caen_code'
  >;
  archived: boolean;
  /** Null while no document 14 is issued. */
  issued: { issueDate: string; snapshot: IssuedSnapshot } | null;
};

export async function loadIssuedSheets(db: DataClient, clientId: string): Promise<IssuedSheets> {
  const [client, document] = await Promise.all([
    db.from('clients').select(`${clientColumns}, archived_at`).eq('id', clientId).maybeSingle(),
    db
      .from('client_documents')
      .select('document_revisions(data_snapshot, document_generations(issue_date))')
      .eq('client_id', clientId)
      .eq('type_key', riskFactorSheetsTypeKey)
      .eq('document_revisions.status', 'issued')
      .returns<
        {
          document_revisions: {
            data_snapshot: IssuedSnapshot;
            document_generations: { issue_date: string };
          }[];
        }[]
      >()
      .maybeSingle(),
  ]);
  if (client.error) throw fromDatabaseError(client.error, 'find client of risk-factor sheets');
  if (document.error) throw fromDatabaseError(document.error, 'issued risk-factor sheets');
  if (!client.data) throw clientNotFound();
  const revision = document.data?.document_revisions[0];
  const { archived_at, ...today } = client.data;
  return {
    client: today,
    archived: archived_at !== null,
    issued: revision
      ? {
          issueDate: revision.document_generations.issue_date,
          snapshot: revision.data_snapshot,
        }
      : null,
  };
}

const workerColumns =
  'id, last_name, first_name, cnp, birth_date, qualification, job_title, commute_minutes, status, job_positions(id, name), client_workplaces!employees_workplace_in_client(id, name, is_registered_office, archived_at)';

export type WorkerRow = Pick<
  Database['public']['Tables']['employees']['Row'],
  | 'id'
  | 'last_name'
  | 'first_name'
  | 'cnp'
  | 'birth_date'
  | 'qualification'
  | 'job_title'
  | 'commute_minutes'
  | 'status'
> & {
  job_positions: { id: string; name: string };
  client_workplaces: {
    id: string;
    name: string;
    is_registered_office: boolean;
    archived_at: string | null;
  } | null;
};

export async function loadWorker(db: DataClient, clientId: string, employeeId: string) {
  const { data, error } = await db
    .from('employees')
    .select(workerColumns)
    .eq('id', employeeId)
    .eq('client_id', clientId)
    .is('archived_at', null)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'find employee of risk-factor sheet');
  if (!data) throw new ApiError('not_found', 'This employee does not exist under this client.');
  return data;
}

export const loadCurrentWorkers = (db: DataClient, clientId: string) =>
  everyRow<WorkerRow>(
    (from, to) =>
      db
        .from('employees')
        .select(workerColumns)
        .eq('client_id', clientId)
        .eq('status', 'active')
        .is('archived_at', null)
        .order('last_name')
        .order('first_name')
        .order('id')
        .range(from, to),
    'employees of risk-factor sheets'
  );

const sheetsOf = ({ issued }: IssuedSheets) => issued?.snapshot.riskFactorSheets.sheets ?? [];

const sheetOf = (sheets: IssuedSheets, worker: WorkerRow) =>
  sheetsOf(sheets).find((sheet) => sheet.positionId === worker.job_positions.id);

const headerReasons = {
  'client.address': 'client_address_missing',
  'client.phone': 'client_phone_missing',
} as const satisfies Record<ReturnType<typeof clientHeaderGaps>[number], RiskSheetCopyClientReason>;

const filled = (value: string | null) => Boolean(value?.trim());

const officeOf = (client: IssuedSheets['client']) => ({
  countyCode: client.county_code,
  locality: client.locality,
  addressLine: client.address_line,
});

export function clientReasons(sheets: IssuedSheets): RiskSheetCopyClientReason[] {
  const { client } = sheets;
  const header = { ...officeOf(client), contactPhone: client.contact_phone };
  return [
    ...(sheets.archived ? (['client_archived'] as const) : []),
    ...(sheets.issued ? [] : (['risk_sheets_not_issued'] as const)),
    ...(sheetsOf(sheets).every(onCurrentForm) ? [] : (['risk_sheets_form_changed'] as const)),
    ...clientHeaderGaps({ client: header }).map((gap) => headerReasons[gap]),
    ...(filled(client.legal_representative_name) && filled(client.legal_representative_role)
      ? []
      : (['client_representative_missing'] as const)),
  ];
}

export const requestReasons = ({ client }: IssuedSheets): RiskSheetCopyRequestReason[] =>
  filled(client.caen_code) ? [] : ['client_caen_missing'];

export function workerReasons(
  sheets: IssuedSheets,
  worker: WorkerRow
): RiskSheetCopyWorkerReason[] {
  const sheet = sheetOf(sheets, worker);
  const workplace = worker.client_workplaces;
  return [
    ...(worker.status === 'terminated' ? (['employee_terminated'] as const) : []),
    ...(sheets.issued && !sheet ? (['risk_sheet_post_not_issued'] as const) : []),
    ...(workplace?.archived_at ? (['employee_workplace_archived'] as const) : []),
    ...(sheet && workplace && !workplace.archived_at && !sheet.workplaceIds.includes(workplace.id)
      ? (['risk_sheet_workplace_not_issued'] as const)
      : []),
    ...(worker.cnp ? [] : (['employee_cnp_missing'] as const)),
  ];
}

/** For workers that neither `clientReasons` nor `workerReasons` keeps out. */
export function copiesData(
  sheets: IssuedSheets,
  workers: readonly WorkerRow[],
  { exam, withRequest }: { exam: MedicalExam; withRequest?: boolean }
) {
  const { branding, issueDate, provider, specialist } = sheets.issued!.snapshot;
  const { client } = sheets;
  return buildRiskSheetCopies({
    issued: { branding, issueDate, provider, specialist },
    client: {
      legalName: client.legal_name,
      representativeName: client.legal_representative_name!,
      representativeRole: client.legal_representative_role!,
      address: printedAddress(officeOf(client)),
      phone: client.contact_phone!,
    },
    request: includesExamRequest({ exam, withRequest })
      ? { exam, caenCode: client.caen_code! }
      : null,
    workers: workers.map((worker) => ({
      lastName: worker.last_name,
      firstName: worker.first_name,
      cnp: worker.cnp!,
      birthDate: worker.birth_date,
      qualification: worker.qualification,
      contractTitle: worker.job_title,
      commuteMinutes: worker.commute_minutes,
      workplace:
        worker.client_workplaces &&
        workplaceLabel({
          name: worker.client_workplaces.name,
          registeredOffice: worker.client_workplaces.is_registered_office,
        }),
      sheet: sheetOf(sheets, worker)!,
    })),
  });
}
