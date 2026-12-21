import {
  type BuiltInDocumentTypeKey,
  documentSetOf,
  type MissingDocumentData,
} from '@ssm-usor/contracts';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';

import { getGetDocumentReadinessQueryKey, useGetDocumentReadiness } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useMe } from '@/features/account/use-me';
import { useDocumentMissingActions } from '@/features/missing-data/document-missing-action';
import { MissingDataList } from '@/features/missing-data/missing-data-list';
import { documentMissingGroups } from '@/features/missing-data/missing-rows';
import { useStartWayBack } from '@/features/missing-data/way-back';

import { setParams } from './document-sets';

export function DocumentMissingRows({
  clientId,
  userId,
  typeKey,
  missing,
  testId,
  title,
}: {
  clientId: string;
  userId: string;
  typeKey: BuiltInDocumentTypeKey;
  missing: readonly MissingDocumentData[];
  testId: string;
  title?: string;
}) {
  const { request, key } = useApi();
  const set = documentSetOf(typeKey);
  const params = setParams(set);
  // A refusal names only codes; the readiness names the positions and evaluations behind them,
  // so the rows are those of the generation form. Without it the codes still lead somewhere.
  const readiness = useGetDocumentReadiness(clientId, params, {
    request,
    query: {
      queryKey: key(getGetDocumentReadinessQueryKey(clientId, params)),
      staleTime: 0,
    },
  });
  const isOwner = useMe().data?.membership?.role === 'owner';
  const startWayBack = useStartWayBack();

  const { renderAction } = useDocumentMissingActions(clientId);
  if (readiness.isPending || (readiness.isFetching && !readiness.isFetchedAfterMount))
    return <Skeleton className="h-16 w-full" />;
  const live = readiness.isSuccess ? readiness.data : undefined;
  const gaps = new Set([
    ...(live?.missing ?? []),
    ...(live?.waitingDocuments?.flatMap((each) => each.missing) ?? []),
  ]);
  const groups = documentMissingGroups({
    missing: live
      ? missing.filter(
          (code) =>
            gaps.has(code) ||
            code === 'documents.own_instructions' ||
            code === 'documents.fire_own_instructions' ||
            (typeKey === 'decision_workers_representative' &&
              live.currentEmployeeCount < 10 &&
              code.startsWith('responsible.workers_representative'))
        )
      : missing,
    readinessLoaded: readiness.isSuccess,
    clientId,
    clash: readiness.data?.workersRepresentativeClash ?? null,
    undecidedJobPositions: readiness.data?.undecidedJobPositions ?? [],
    incompleteRiskEvaluations: readiness.data?.incompleteRiskEvaluations ?? [],
    incompleteFireSubstances: readiness.data?.incompleteFireSubstances ?? [],
    workplacesWithoutExtinguisher: readiness.data?.workplacesWithoutExtinguisher ?? [],
    unansweredRiskSheets: readiness.data?.unansweredRiskSheets,
    currentEmployeeCount: readiness.data?.currentEmployeeCount,
    canEditOrganization: isOwner,
    set,
  });
  if (groups.length === 0)
    return (
      <p className="text-sm">Datele lipsă au fost completate. Poți genera din nou documentul.</p>
    );
  return (
    <>
      {title && (
        <Notice variant="destructive" data-testid="documents-error">
          {`Nu am putut genera din nou „${title}”. Completează mai întâi:`}
        </Notice>
      )}
      <MissingDataList
        groups={groups}
        testId={testId}
        onFollow={() => startWayBack({ userId, clientId, to: 'document', typeKey })}
        renderAction={renderAction}
      />
    </>
  );
}
