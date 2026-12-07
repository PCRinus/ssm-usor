import type { WorkerFacts } from '@ssm-usor/contracts';

import type { Database } from '../../database.types';
import { sentColumns } from '../../lib/partial-update';

export const workerFactColumns =
  'cor_code, citizenship, first_employment_on, occupation_started_on, marital_status, children_in_care, minor_children_in_care, other_dependants';

type WorkerFactColumns = Pick<
  Database['public']['Tables']['employees']['Row'],
  | 'cor_code'
  | 'citizenship'
  | 'first_employment_on'
  | 'occupation_started_on'
  | 'marital_status'
  | 'children_in_care'
  | 'minor_children_in_care'
  | 'other_dependants'
>;

export function toWorkerFacts(row?: WorkerFactColumns | null): WorkerFacts {
  return {
    corCode: row?.cor_code ?? null,
    citizenship: row?.citizenship ?? null,
    firstEmploymentOn: row?.first_employment_on ?? null,
    occupationStartedOn: row?.occupation_started_on ?? null,
    maritalStatus: row?.marital_status ?? null,
    childrenInCare: row?.children_in_care ?? null,
    minorChildrenInCare: row?.minor_children_in_care ?? null,
    otherDependants: row?.other_dependants ?? null,
  };
}

export function workerFactsChanges(facts?: Partial<WorkerFacts>) {
  return sentColumns({
    cor_code: facts?.corCode,
    citizenship: facts?.citizenship,
    first_employment_on: facts?.firstEmploymentOn,
    occupation_started_on: facts?.occupationStartedOn,
    marital_status: facts?.maritalStatus,
    children_in_care: facts?.childrenInCare,
    minor_children_in_care: facts?.minorChildrenInCare,
    other_dependants: facts?.otherDependants,
  });
}
