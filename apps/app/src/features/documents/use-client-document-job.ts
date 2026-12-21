import type { ClientDocumentJob, ClientDocumentJobAction, DocumentSet } from '@ssm-usor/contracts';
import { useEffect, useRef, useState } from 'react';

import {
  getGetClientDocumentJobQueryKey,
  getGetClientOverviewQueryKey,
  getGetCurrentClientDocumentJobQueryKey,
  getGetDashboardSummaryQueryKey,
  getListClientDocumentsQueryKey,
  getListClientsQueryKey,
  getListDocumentsBehindQueryKey,
  useGetClientDocumentJob,
  useGetCurrentClientDocumentJob,
  useStartClientDocumentJob,
} from '@/api/generated/api';
import { apiErrorBody, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { invalidateClientDutiesAcknowledgements } from '@/features/duties-acknowledgements/use-duties-acknowledgement';
import { behindSummaryQueryKey } from '@/features/legislation/use-behind-summary';
import { commonFailure } from '@/lib/api-errors';

import { setParams } from './document-sets';

const pollIntervalMs = 1500;

const storageKey = (userId: string, clientId: string, set: DocumentSet) =>
  `ssm-usor:client-doc-job:${userId}:${clientId}:${set}`;

function readTrackedJobId(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeTrackedJobId(key: string, jobId: string | null) {
  try {
    if (jobId) sessionStorage.setItem(key, jobId);
    else sessionStorage.removeItem(key);
  } catch {
    return;
  }
}

function startFailureMessage(cause: unknown): string {
  const body = apiErrorBody(cause);
  return (
    commonFailure(cause) ??
    (cause instanceof ApiHttpError &&
    (cause.status === 409 || cause.status === 503) &&
    body?.message
      ? body.message
      : 'Operațiunea nu a putut porni. Verifică conexiunea și încearcă din nou.')
  );
}

export function useClientDocumentJob({
  set,
  clientId,
  userId,
  readOnly,
}: {
  set: DocumentSet;
  clientId: string;
  userId: string;
  readOnly: boolean;
}) {
  const { request, queryClient, key: userKey } = useApi();
  const trackKey = storageKey(userId, clientId, set);
  const [tracked, setTracked] = useState<{ scope: string; jobId: string | null }>(() => ({
    scope: trackKey,
    jobId: readTrackedJobId(trackKey),
  }));
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);

  if (tracked.scope !== trackKey) {
    setTracked({ scope: trackKey, jobId: readTrackedJobId(trackKey) });
    setDismissedId(null);
    setStartError(null);
  }
  const trackedJobId = tracked.scope === trackKey ? tracked.jobId : null;

  const currentQuery = useGetCurrentClientDocumentJob(clientId, setParams(set), {
    request,
    query: {
      queryKey: userKey(getGetCurrentClientDocumentJobQueryKey(clientId, setParams(set))),
      enabled: !readOnly,
    },
  });

  const activeJobId = currentQuery.data?.job?.id ?? trackedJobId;

  const jobQuery = useGetClientDocumentJob(clientId, activeJobId ?? '', {
    request,
    query: {
      queryKey: userKey(getGetClientDocumentJobQueryKey(clientId, activeJobId ?? '')),
      enabled: Boolean(activeJobId),
      refetchInterval: (query) => {
        const job = query.state.data?.job;
        if (!job) return pollIntervalMs;
        return job.finishedAt === null ? pollIntervalMs : false;
      },
    },
  });

  const job: ClientDocumentJob | null = jobQuery.data?.job ?? currentQuery.data?.job ?? null;
  const runningJob = job && job.finishedAt === null ? job : null;
  const finishedJob = job && job.finishedAt !== null && job.id !== dismissedId ? job : null;

  const handled = job ? job.done + job.skipped + job.failed : 0;
  const lastHandledRef = useRef<{ jobId: string; count: number; finished: boolean } | null>(null);

  useEffect(() => {
    if (!job) return;
    const prev = lastHandledRef.current;
    const progressed =
      !prev ||
      prev.jobId !== job.id ||
      prev.count !== handled ||
      prev.finished !== (job.finishedAt !== null);
    if (!progressed) return;
    const justFinished =
      job.finishedAt !== null && (!prev || !prev.finished || prev.jobId !== job.id);
    lastHandledRef.current = {
      jobId: job.id,
      count: handled,
      finished: job.finishedAt !== null,
    };

    if (handled > 0 || justFinished) {
      void queryClient.invalidateQueries({ queryKey: getListClientDocumentsQueryKey(clientId) });
    }
    if (justFinished) {
      writeTrackedJobId(trackKey, null);
      void queryClient.invalidateQueries({
        queryKey: getGetCurrentClientDocumentJobQueryKey(clientId, setParams(set)),
      });
      void queryClient.invalidateQueries({ queryKey: getListDocumentsBehindQueryKey() });
      void queryClient.invalidateQueries({ queryKey: behindSummaryQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetClientOverviewQueryKey(clientId) });
      void queryClient.invalidateQueries({ queryKey: getListClientsQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
      if (
        job.action === 'issue' &&
        job.items.some((item) => item.typeKey === 'ssm_duties' && item.status === 'done')
      ) {
        void invalidateClientDutiesAcknowledgements(queryClient, clientId);
      }
    }
  }, [job, handled, clientId, set, trackKey, queryClient]);

  const staleTracked =
    trackedJobId !== null &&
    jobQuery.isError &&
    jobQuery.error instanceof ApiHttpError &&
    jobQuery.error.status === 404;

  useEffect(() => {
    if (staleTracked) writeTrackedJobId(trackKey, null);
  }, [staleTracked, trackKey]);

  const startMutation = useStartClientDocumentJob({ request });

  async function start(
    action: ClientDocumentJobAction,
    options?: { documentIds?: string[]; sectionId?: string }
  ) {
    setStartError(null);
    try {
      const { job: created } = await startMutation.mutateAsync({
        clientId,
        data: {
          set,
          action,
          ...(options?.documentIds ? { documentIds: options.documentIds } : {}),
          ...(options?.sectionId ? { sectionId: options.sectionId } : {}),
        },
      });
      writeTrackedJobId(trackKey, created.id);
      setTracked({ scope: trackKey, jobId: created.id });
      setDismissedId(null);
      queryClient.setQueryData(userKey(getGetClientDocumentJobQueryKey(clientId, created.id)), {
        job: created,
      });
      queryClient.setQueryData(
        userKey(getGetCurrentClientDocumentJobQueryKey(clientId, setParams(set))),
        { job: created }
      );
      return created;
    } catch (cause) {
      const body = apiErrorBody(cause);
      if (
        cause instanceof ApiHttpError &&
        cause.status === 409 &&
        body?.reason === 'document_job_running'
      ) {
        void currentQuery.refetch();
      }
      setStartError(startFailureMessage(cause));
      return null;
    }
  }

  function dismissFinished() {
    if (finishedJob) setDismissedId(finishedJob.id);
    writeTrackedJobId(trackKey, null);
    setTracked({ scope: trackKey, jobId: null });
  }

  return {
    runningJob,
    finishedJob,
    starting: startMutation.isPending,
    startError,
    clearStartError: () => setStartError(null),
    start,
    dismissFinished,
  };
}
