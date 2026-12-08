import type { SigningAgreementParty } from '@ssm-usor/contracts';

import type { AdminClient } from '../../lib/admin-db';
import { type DataClient, fromDatabaseError } from '../../lib/db';

export const statementAgreementVersion = 2;

export async function getStatementAgreement(db: DataClient | AdminClient, employeeId: string) {
  const { data: row, error } = await db
    .from('employee_signing_agreements')
    .select('state, text_version, employee_signed_at')
    .eq('employee_id', employeeId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'statement agreement');
  if (row?.state === 'withdrawn') return 'agreement_withdrawn';
  if (!row || row.text_version < statementAgreementVersion) return 'agreement_required';
  if (row.state === 'generated') {
    return row.employee_signed_at ? 'agreement_pending' : 'agreement_required';
  }
  return null;
}

export type AgreementStateRow = {
  state: string;
  text_version?: number;
  storage_path: string | null;
  employee_signed_at: string | null;
  employer_signed_at: string | null;
};

/**
 * The employee signs first, from their first sign-in, before any member records the agreement
 * (ADR 023: the act is the first thing the portal offers); the employer after, each once, while
 * the agreement is not settled.
 */
export const awaits = (row: AgreementStateRow | null, party: SigningAgreementParty) =>
  party === 'employee'
    ? row === null ||
      (row.state === 'generated' && row.employee_signed_at === null) ||
      (row.state !== 'withdrawn' && row.text_version === 1)
    : !!row &&
      row.state === 'generated' &&
      row.employee_signed_at !== null &&
      row.employer_signed_at === null &&
      !!row.storage_path;

export const awaitedParty = (row: AgreementStateRow): SigningAgreementParty | null =>
  awaits(row, 'employee') ? 'employee' : awaits(row, 'employer') ? 'employer' : null;
