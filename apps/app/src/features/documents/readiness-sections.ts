import { type DocumentSet, numberedTitle } from '@ssm-usor/contracts';

import type { DocumentReadinessResponse } from '@/api/generated/api';
import { documentMissingGroups, type MissingGroup } from '@/features/missing-data/missing-rows';

import { notGeneratedTitles } from './document-labels';

export type WaitingDocumentGroups = {
  typeKey: DocumentReadinessResponse['waitingDocuments'][number]['typeKey'];
  title: string;
  groups: MissingGroup[];
};

export function hasRiskZonesDecidedGap(
  readiness: DocumentReadinessResponse | undefined,
  generatedTypeKeys: readonly string[] = []
) {
  if (!readiness) return false;
  if (readiness.missing.includes('risk_zones.decided')) return true;
  return (readiness.waitingDocuments ?? []).some(
    (each) =>
      !generatedTypeKeys.includes(each.typeKey) && each.missing.includes('risk_zones.decided')
  );
}

export function buildReadinessSections({
  readiness,
  clientId,
  set,
  canEditOrganization,
  canDeclareNoRiskZones = false,
  generatedTypeKeys = [],
}: {
  readiness: DocumentReadinessResponse | undefined;
  clientId: string;
  set: DocumentSet;
  canEditOrganization: boolean;
  canDeclareNoRiskZones?: boolean;
  generatedTypeKeys?: readonly string[];
}): {
  blocking: MissingGroup[];
  waiting: WaitingDocumentGroups[];
} {
  if (!readiness) return { blocking: [], waiting: [] };
  const blocking = documentMissingGroups({
    missing: readiness.missing,
    clientId,
    clash: readiness.workersRepresentativeClash,
    currentEmployeeCount: readiness.currentEmployeeCount,
    undecidedJobPositions: readiness.undecidedJobPositions,
    incompleteRiskEvaluations: readiness.incompleteRiskEvaluations,
    incompleteFireSubstances: readiness.incompleteFireSubstances,
    workplacesWithoutExtinguisher: readiness.workplacesWithoutExtinguisher,
    canEditOrganization,
    canDeclareNoRiskZones,
    set,
  });
  // A document that exists is not generated with the set, whatever it waits for.
  const waiting = (readiness.waitingDocuments ?? [])
    .filter((each) => !generatedTypeKeys.includes(each.typeKey))
    .map((each) => ({
      typeKey: each.typeKey,
      title: numberedTitle(each.typeKey, notGeneratedTitles[each.typeKey]),
      groups: documentMissingGroups({
        missing: each.missing,
        clientId,
        clash: null,
        undecidedJobPositions: [],
        unansweredRiskSheets: readiness.unansweredRiskSheets,
        canEditOrganization,
        canDeclareNoRiskZones,
        set,
      }),
    }))
    .filter((each) => each.groups.length > 0);
  return { blocking, waiting };
}
