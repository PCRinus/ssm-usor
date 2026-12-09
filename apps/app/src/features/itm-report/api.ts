import type {
  ItmReportResponse,
  ItmReportSemester,
  ItmReportState,
  MarkItmReportSentRequest,
  UpdateItmReportRequest,
} from '@ssm-usor/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';

import { apiFetch, type ApiRequestOptions } from '@/api/http';
import { useApi } from '@/api/use-api';

// Written by hand against the contract while the API is built on another branch: these names
// and keys are the ones orval will generate, so the swap to `@/api/generated/api` stays here.

export type ItmReportSummary = {
  semester: ItmReportSemester;
  deadline: string;
  state: ItmReportState;
  sentOn: string | null;
};

export type ItmReportListResponse = { items: ItmReportSummary[] };

export type ItmReportFileOutput = 'file' | 'pdf';

const reportsPath = '/organization/itm-reports';
const reportPath = ({ year, half }: ItmReportSemester) => `${reportsPath}/${year}/${half}`;

export const getListItmReportsQueryKey = () => [reportsPath] as const;

export const getGetItmReportQueryKey = (semester: ItmReportSemester) =>
  [reportPath(semester)] as const;

export const listItmReports = (options?: ApiRequestOptions) =>
  apiFetch<ItmReportListResponse>(reportsPath, { ...options, method: 'GET' });

export const getItmReport = (semester: ItmReportSemester, options?: ApiRequestOptions) =>
  apiFetch<ItmReportResponse>(reportPath(semester), { ...options, method: 'GET' });

function withJson(options: ApiRequestOptions | undefined, method: string, body: unknown) {
  const headers = new Headers(options?.headers);
  headers.set('Content-Type', 'application/json');
  return { ...options, method, headers, body: JSON.stringify(body) };
}

export const updateItmReport = (
  semester: ItmReportSemester,
  body: UpdateItmReportRequest,
  options?: ApiRequestOptions
) => apiFetch<ItmReportResponse>(reportPath(semester), withJson(options, 'PATCH', body));

export const markItmReportSent = (
  semester: ItmReportSemester,
  body: MarkItmReportSentRequest,
  options?: ApiRequestOptions
) => apiFetch<ItmReportResponse>(`${reportPath(semester)}/sent`, withJson(options, 'POST', body));

export const unmarkItmReportSent = (semester: ItmReportSemester, options?: ApiRequestOptions) =>
  apiFetch<ItmReportResponse>(`${reportPath(semester)}/sent`, { ...options, method: 'DELETE' });

export const getItmReportFile = (
  semester: ItmReportSemester,
  output: ItmReportFileOutput,
  options?: ApiRequestOptions
) => apiFetch<Blob>(`${reportPath(semester)}/file?output=${output}`, { ...options, method: 'GET' });

export function useItmReports(enabled: boolean) {
  const { request, ready, key } = useApi();
  return useQuery({
    queryKey: key(getListItmReportsQueryKey()),
    queryFn: ({ signal }) => listItmReports({ ...request, signal }),
    enabled: ready && enabled,
  });
}

export function useItmReport(semester: ItmReportSemester | null) {
  const { request, ready, key } = useApi();
  return useQuery({
    queryKey: key(getGetItmReportQueryKey(semester ?? { year: 0, half: 1 })),
    queryFn: ({ signal }) => getItmReport(semester!, { ...request, signal }),
    enabled: ready && semester !== null,
  });
}

// Every change answers with the whole report, which replaces the cached one; the list only
// carries the state and the day it was sent.
function useReportChange<Variables>(
  semester: ItmReportSemester,
  send: (variables: Variables, options: ApiRequestOptions) => Promise<ItmReportResponse>
) {
  const { request, queryClient, key } = useApi();
  return useMutation({
    mutationFn: (variables: Variables) => send(variables, request),
    onSuccess: (response) => {
      queryClient.setQueryData(key(getGetItmReportQueryKey(semester)), response);
      void queryClient.invalidateQueries({ queryKey: key(getListItmReportsQueryKey()) });
    },
  });
}

export const useUpdateItmReport = (semester: ItmReportSemester) =>
  useReportChange<UpdateItmReportRequest>(semester, (body, options) =>
    updateItmReport(semester, body, options)
  );

export const useMarkItmReportSent = (semester: ItmReportSemester) =>
  useReportChange<MarkItmReportSentRequest>(semester, (body, options) =>
    markItmReportSent(semester, body, options)
  );

export const useUnmarkItmReportSent = (semester: ItmReportSemester) =>
  useReportChange<void>(semester, (_, options) => unmarkItmReportSent(semester, options));
