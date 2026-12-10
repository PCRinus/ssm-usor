import type {
  ItmReportSemester,
  StartItmReportSigningRequest,
  UpdateItmReportRequest,
} from '@ssm-usor/contracts';
import { useMutation } from '@tanstack/react-query';

import {
  getGetDashboardSummaryQueryKey,
  getGetItmReportQueryKey,
  getGetItmReportSigningProposalsQueryKey,
  getItmReportFile,
  type GetItmReportFileOutput,
  getListItmReportsQueryKey,
  getListMySignaturesQueryKey,
  getSignedItmReportFile,
  type ItmReportResponse,
  markItmReportSent,
  type MarkItmReportSentRequest,
  startItmReportSigning,
  unmarkItmReportSent,
  updateItmReport,
  useGetItmReport,
  useGetItmReportSigningProposals,
  useListItmReports,
} from '@/api/generated/api';
import type { ApiRequestOptions } from '@/api/http';
import { useApi } from '@/api/use-api';

export type ItmReportFileOutput = GetItmReportFileOutput;

export const downloadItmReport = (
  { year, half }: ItmReportSemester,
  output: ItmReportFileOutput,
  options: ApiRequestOptions
) => getItmReportFile(year, half, { output }, options);

export const downloadSignedItmReport = (
  { year, half }: ItmReportSemester,
  options: ApiRequestOptions
) => getSignedItmReportFile(year, half, options);

export function useItmReports() {
  const { request, ready, key } = useApi();
  return useListItmReports({
    request,
    // Computed from the organization and its clients, which other screens change.
    query: { queryKey: key(getListItmReportsQueryKey()), enabled: ready, staleTime: 0 },
  });
}

export function useItmReport(semester: ItmReportSemester | null) {
  const { request, ready, key } = useApi();
  const year = semester?.year ?? 0;
  const half = semester?.half ?? 1;
  return useGetItmReport(year, half, {
    request,
    query: {
      queryKey: key(getGetItmReportQueryKey(year, half)),
      enabled: ready && !!semester,
      staleTime: 0,
    },
  });
}

// Every change answers with the whole report, which replaces the cached one; the list only
// carries the state and the day it was sent.
function useReportChange<Variables>(
  { year, half }: ItmReportSemester,
  send: (variables: Variables, options: ApiRequestOptions) => Promise<ItmReportResponse>,
  { changesSent = false } = {}
) {
  const { request, queryClient, key } = useApi();
  return useMutation({
    mutationFn: (variables: Variables) => send(variables, request),
    onSuccess: (response) => {
      const reportKey = key(getGetItmReportQueryKey(year, half));
      const before = queryClient.getQueryData<ItmReportResponse>(reportKey);
      queryClient.setQueryData(reportKey, response);
      void queryClient.invalidateQueries({ queryKey: key(getListItmReportsQueryKey()) });
      // A round's requests are in the signers' lists and the dashboard's count of them; a change
      // during a round voids them.
      const requestsChanged = Boolean(before?.report.signing || response.report.signing);
      if (requestsChanged) {
        const mySignatures = getListMySignaturesQueryKey()[0];
        void queryClient.invalidateQueries({
          predicate: ({ queryKey: [path] }) => path === mySignatures,
        });
      }
      // The dashboard reminds of the report until it is marked sent.
      if (changesSent || requestsChanged) {
        void queryClient.invalidateQueries({ queryKey: key(getGetDashboardSummaryQueryKey()) });
      }
    },
  });
}

export const useUpdateItmReport = (semester: ItmReportSemester) =>
  useReportChange<UpdateItmReportRequest>(semester, (body, options) =>
    updateItmReport(semester.year, semester.half, body, options)
  );

export const useMarkItmReportSent = (semester: ItmReportSemester) =>
  useReportChange<MarkItmReportSentRequest>(
    semester,
    (body, options) => markItmReportSent(semester.year, semester.half, body, options),
    { changesSent: true }
  );

export const useUnmarkItmReportSent = (semester: ItmReportSemester) =>
  useReportChange<void>(
    semester,
    (_, options) => unmarkItmReportSent(semester.year, semester.half, options),
    { changesSent: true }
  );

export function useItmReportSigningProposals({ year, half }: ItmReportSemester, enabled: boolean) {
  const { request, ready, key } = useApi();
  return useGetItmReportSigningProposals(year, half, {
    request,
    // Read from the members and the organization's data, which other screens change.
    query: {
      queryKey: key(getGetItmReportSigningProposalsQueryKey(year, half)),
      enabled: ready && enabled,
      staleTime: 0,
    },
  });
}

export const useStartItmReportSigning = (semester: ItmReportSemester) =>
  useReportChange<StartItmReportSigningRequest>(semester, (body, options) =>
    startItmReportSigning(semester.year, semester.half, body, options)
  );
