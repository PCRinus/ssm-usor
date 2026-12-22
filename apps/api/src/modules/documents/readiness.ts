import type { DocumentReadinessResponse, DocumentSet } from '@ssm-usor/contracts';

import type { DataClient } from '../../lib/db';
import {
  hasRiskEvaluator,
  undecidedJobPositions,
  waitingDocuments,
  workersRepresentativeClash,
} from './context';
import { loadDocumentFacts, type Preparer, type StoredDocumentFacts } from './facts';
import { incompleteFireSubstances, workplacesWithoutExtinguisher } from './fire-safety';
import { incompleteRiskEvaluations } from './risk-assessment';
import { exposedToIonizingRadiation, unansweredRiskSheets } from './risk-factor-sheets';
import { rulesOf } from './sets';

export async function loadDocumentReadiness(
  db: DataClient,
  clientId: string,
  preparer: Preparer,
  set: DocumentSet
): Promise<DocumentReadinessResponse> {
  return readinessOf(await loadDocumentFacts(db, clientId, preparer, set));
}

export function readinessOf(facts: StoredDocumentFacts): DocumentReadinessResponse {
  // The date and the first decision number are asked when generating; neither can be missing.
  const missing = rulesOf(facts, {
    issueDate: '2000-01-01',
    period: null,
    firstDecisionNumber: 1,
  }).missing();
  return {
    ready: missing.length === 0,
    missing,
    hints:
      facts.set === 'occupational_safety'
        ? [
            ...(hasRiskEvaluator(facts) ? [] : ['provider.riskEvaluator' as const]),
            ...(exposedToIonizingRadiation(facts)
              ? ['risk_factor_sheets.ionizing_radiation' as const]
              : []),
          ]
        : [],
    currentEmployeeCount: facts.currentEmployeeCount,
    workersRepresentativeClash: missing.includes(
      'responsible.workers_representative_is_legal_representative'
    )
      ? workersRepresentativeClash(facts)
      : null,
    undecidedJobPositions: undecidedJobPositions(
      facts,
      facts.set === 'occupational_safety' ? ['equipment', 'instructions'] : ['fire_instructions']
    ),
    incompleteRiskEvaluations:
      facts.set === 'occupational_safety'
        ? incompleteRiskEvaluations(
            facts.riskEvaluations,
            facts.jobPositions,
            facts.client.sensitiveGroupsState
          )
        : [],
    waitingDocuments: facts.set === 'occupational_safety' ? waitingDocuments(facts) : [],
    unansweredRiskSheets:
      facts.set === 'occupational_safety'
        ? unansweredRiskSheets(facts)
        : { positions: [], workplaces: [] },
    incompleteFireSubstances:
      facts.set === 'fire_safety' ? incompleteFireSubstances(facts.fireSafety.substances) : [],
    workplacesWithoutExtinguisher:
      facts.set === 'fire_safety' ? workplacesWithoutExtinguisher(facts) : [],
  };
}
