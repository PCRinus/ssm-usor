import type { SigningAgreementParty, StatementAgreementStanding } from '@ssm-usor/contracts';

import type { AdminClient } from '../../lib/admin-db';
import { type DataClient, fromDatabaseError } from '../../lib/db';

export const statementAgreementVersion = 2;

const settledStates = new Set(['signed_electronically', 'signed_on_paper', 'in_contract']);

export type AgreementRenewalRow = {
  text_version: number;
  storage_path: string;
  employee_signed_at: string;
};

export const renewalColumns =
  'employee_signing_agreement_renewals(text_version, storage_path, employee_signed_at)';

export type AgreementStateRow = {
  state: string;
  text_version?: number;
  storage_path: string | null;
  employee_signed_at: string | null;
  employer_signed_at: string | null;
  employee_signing_agreement_renewals?: AgreementRenewalRow | null;
};

export const renewalOf = (row: AgreementStateRow | null) =>
  row?.employee_signing_agreement_renewals ?? null;

const renewable = (row: AgreementStateRow) =>
  settledStates.has(row.state) && (row.text_version ?? 1) < statementAgreementVersion;

/**
 * The employee signs first, from their first sign-in, before any member records the agreement
 * (ADR 023: the act is the first thing the portal offers); the employer after, each once, while
 * the agreement is not settled. A settled agreement on the old text stays in force; its newer text
 * is offered only to a worker with a statement to give (ADR 050: before their first statement),
 * and waits beside it for the employer once the worker signed it.
 */
export const awaits = (
  row: AgreementStateRow | null,
  party: SigningAgreementParty,
  offerRenewal = false
) => {
  if (party === 'employee') {
    return (
      row === null ||
      (row.state === 'generated' && row.employee_signed_at === null) ||
      (offerRenewal && renewable(row) && renewalOf(row) === null)
    );
  }
  if (!row) return false;
  if (renewable(row)) return renewalOf(row) !== null;
  return (
    row.state === 'generated' &&
    row.employee_signed_at !== null &&
    row.employer_signed_at === null &&
    !!row.storage_path
  );
};

export const awaitedFile = (row: AgreementStateRow | null) =>
  renewalOf(row)?.storage_path ?? row?.storage_path ?? null;

export const awaitedParty = (
  row: AgreementStateRow,
  offerRenewal = false
): SigningAgreementParty | null =>
  awaits(row, 'employee', offerRenewal) ? 'employee' : awaits(row, 'employer') ? 'employer' : null;

export function statementAgreementStanding(
  row: AgreementStateRow | null
): StatementAgreementStanding | null {
  if (!row) return 'none';
  if (row.state === 'withdrawn') return 'withdrawn';
  if (awaits(row, 'employer')) return 'awaiting_employer';
  if (row.state === 'generated') return 'none';
  if ((row.text_version ?? 1) < statementAgreementVersion) return 'old_text';
  return null;
}

const standingRefusals = {
  none: 'agreement_required',
  old_text: 'agreement_required',
  awaiting_employer: 'agreement_pending',
  withdrawn: 'agreement_withdrawn',
} as const;

export async function getStatementAgreement(db: DataClient | AdminClient, employeeId: string) {
  const { data: row, error } = await db
    .from('employee_signing_agreements')
    .select(
      `state, text_version, storage_path, employee_signed_at, employer_signed_at, ${renewalColumns}`
    )
    .eq('employee_id', employeeId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'statement agreement');
  const standing = statementAgreementStanding(row);
  return standing ? standingRefusals[standing] : null;
}

export async function offersRenewal(
  db: DataClient | AdminClient,
  row: AgreementStateRow | null,
  employeeId: string
) {
  if (!row || !renewable(row) || renewalOf(row) !== null) return false;
  const { data, error } = await db
    .from('work_accident_statements')
    .select('id, work_accident_cases!work_accident_statements_case!inner()')
    .eq('employee_id', employeeId)
    .eq('state', 'requested')
    .eq('work_accident_cases.ending', 'none')
    .is('work_accident_cases.deleting_at', null)
    .limit(1);
  if (error) throw fromDatabaseError(error, 'requested statements');
  return data.length > 0;
}
