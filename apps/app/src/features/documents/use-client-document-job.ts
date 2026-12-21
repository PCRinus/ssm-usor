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
const jobLifetimeMs = 60 * 60 * 1000;
const recentJobWindowMs = 24 * 60 * 60 * 1000;

const trackedKey = (userId: string, clientId: string, set: DocumentSet) =>
  `ssm-usor:client-doc-job:${userId}:${clientId}:${set}`;
const dismissedKey = (userId: string, clientId: string, set: DocumentSet) =>
  `ssm-usor:client-doc-job-dismissed:${userId}:${clientId}:${set}`;

function readStorage(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    return;
  }
}

function isJobRunning(job: ClientDocumentJob | null): boolean {
  if (!job || job.finishedAt !== null) return false;
  return Date.now() - Date.parse(job.requestedAt) < jobLifetimeMs;
}

function isJobRecent(job: ClientDocumentJob): boolean {
  return Date.now() - Date.parse(job.requestedAt) < recentJobWindowMs;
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
  const scope = `${userId}:${clientId}:${set}`;
  const tKey = trackedKey(userId, clientId, set);
  const dKey = dismissedKey(userId, clientId, set);

  const [state, setState] = useState<{
    scope: string;
    trackedJobId: string | null;
    dismissedJobId: string | null;
  }>(() => ({
    scope,
    trackedJobId: readStorage(tKey),
    dismissedJobId: readStorage(dKey),
  }));
  const [startError, setStartError] = useState<string | null>(null);

  if (state.scope !== scope) {
    setState({
      scope,
      trackedJobId: readStorage(tKey),
      dismissedJobId: readStorage(dKey),
    });
    setStartError(null);
  }
  const trackedJobId = state.scope === scope ? state.trackedJobId : null;
  const dismissedJobId = state.scope === scope ? state.dismissedJobId : null;

  const currentQuery = useGetCurrentClientDocumentJob(clientId, setParams(set), {
    request,
    query: {
      queryKey: userKey(getGetCurrentClientDocumentJobQueryKey(clientId, setParams(set))),
      enabled: !readOnly,
    },
  });

  const serverJob = currentQuery.data?.job ?? null;
  // Once /current has answered, it is authoritative for the newest job of the last 24h so a
  // colleague's new job immediately supersedes a previously tracked finished result.
  const activeJobId = currentQuery.isSuccess
    ? (serverJob?.id ?? null)
    : (serverJob?.id ?? trackedJobId ?? null);

  const jobQuery = useGetClientDocumentJob(clientId, activeJobId ?? '', {
    request,
    query: {
      queryKey: userKey(getGetClientDocumentJobQueryKey(clientId, activeJobId ?? '')),
      enabled: Boolean(activeJobId),
      retry: (count, error) =>
        !(error instanceof ApiHttpError && error.status === 404) && count < 2,
      refetchInterval: (query) => {
        if (query.state.error instanceof ApiHttpError && query.state.error.status === 404) {
          return false;
        }
        const current = query.state.data?.job;
        if (!current) return false;
        return isJobRunning(current) ? pollIntervalMs : false;
      },
    },
  });

  const missingTracked =
    trackedJobId !== null &&
    activeJobId === trackedJobId &&
    jobQuery.isError &&
    jobQuery.error instanceof ApiHttpError &&
    jobQuery.error.status === 404;

  const syncedJobId = currentQuery.isSuccess ? (serverJob?.id ?? null) : trackedJobId;

  useEffect(() => {
    if (missingTracked) {
      writeStorage(tKey, null);
    } else if (currentQuery.isSuccess && syncedJobId !== trackedJobId) {
      writeStorage(tKey, syncedJobId);
    }
  }, [missingTracked, currentQuery.isSuccess, syncedJobId, trackedJobId, tKey]);

  const queriedJob = jobQuery.data?.job ?? null;
  const candidateJob: ClientDocumentJob | null = missingTracked
    ? serverJob
    : queriedJob && queriedJob.id === activeJobId
      ? queriedJob
      : serverJob;
  const rawJob = candidateJob && isJobRecent(candidateJob) ? candidateJob : null;
  const runningJob = rawJob && isJobRunning(rawJob) ? rawJob : null;
  const finishedJob =
    rawJob && rawJob.finishedAt !== null && rawJob.id !== dismissedJobId ? rawJob : null;

  const handled = rawJob ? rawJob.done + rawJob.skipped + rawJob.failed : 0;
  const lastHandledRef = useRef<{ jobId: string; count: number; finished: boolean } | null>(null);

  useEffect(() => {
    if (!rawJob) return;
    const doneNow = !isJobRunning(rawJob);
    const prev = lastHandledRef.current;
    const progressed =
      !prev || prev.jobId !== rawJob.id || prev.count !== handled || prev.finished !== doneNow;
    if (!progressed) return;
    const justFinished = doneNow && prev !== null && prev.jobId === rawJob.id && !prev.finished;
    lastHandledRef.current = { jobId: rawJob.id, count: handled, finished: doneNow };

    if (prev !== null && (handled > prev.count || justFinished)) {
      void queryClient.invalidateQueries({ queryKey: getListClientDocumentsQueryKey(clientId) });
    }
    if (justFinished) {
      void queryClient.invalidateQueries({
        queryKey: getGetCurrentClientDocumentJobQueryKey(clientId, setParams(set)),
      });
      void queryClient.invalidateQueries({ queryKey: getListDocumentsBehindQueryKey() });
      void queryClient.invalidateQueries({ queryKey: behindSummaryQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetClientOverviewQueryKey(clientId) });
      void queryClient.invalidateQueries({ queryKey: getListClientsQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
      if (
        rawJob.action === 'issue' &&
        rawJob.items.some((item) => item.typeKey === 'ssm_duties' && item.status === 'done')
      ) {
        void invalidateClientDutiesAcknowledgements(queryClient, clientId);
      }
    }
  }, [rawJob, handled, clientId, set, queryClient]);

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
      writeStorage(tKey, created.id);
      writeStorage(dKey, null);
      setState({ scope, trackedJobId: created.id, dismissedJobId: null });
      const currentKey = userKey(getGetCurrentClientDocumentJobQueryKey(clientId, setParams(set)));
      await queryClient.cancelQueries({ queryKey: currentKey });
      queryClient.setQueryData(userKey(getGetClientDocumentJobQueryKey(clientId, created.id)), {
        job: created,
      });
      queryClient.setQueryData(currentKey, { job: created });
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
    const id = finishedJob?.id ?? rawJob?.id ?? null;
    writeStorage(tKey, null);
    writeStorage(dKey, id);
    setState({ scope, trackedJobId: null, dismissedJobId: id });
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
