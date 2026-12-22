import { maxPageSize } from '@ssm-usor/contracts';
import { type QueryClient, useQuery } from '@tanstack/react-query';

import {
  type EmployeeListResponse,
  getGetTrainingProposalUrl,
  getGetTrainingSheetsQueryKey,
  getListEmployeesQueryKey,
  getListJobPositionsQueryKey,
  getListOrganizationEmployeesQueryKey,
  getListTrainingsQueryKey,
  listEmployees,
  type TrainingProposalRequest,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { invalidateSignatures } from '@/features/signatures/signature-queries';

export type CurrentEmployee = EmployeeListResponse['items'][number];

// A training changes the trainings held, every attendee's records and signature requests, their
// training state on the employee page, both employee lists that show that state, and the
// positions' count of workers to train.
export function invalidateTrainings(queryClient: QueryClient, clientId: string) {
  const employeesPrefix = getListEmployeesQueryKey(clientId)[0];
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: getListTrainingsQueryKey(clientId) }),
    queryClient.invalidateQueries({
      predicate: ({ queryKey: [key] }) =>
        typeof key === 'string' &&
        (key === employeesPrefix || key.startsWith(`${employeesPrefix}/`)),
    }),
    queryClient.invalidateQueries({ queryKey: getListOrganizationEmployeesQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListJobPositionsQueryKey(clientId) }),
    invalidateSignatures(queryClient, clientId),
  ]);
}

// The API brings the stored sheets up to date from a queue once the save has answered, and a
// download link names a version: without another look the page would offer the PDF from before.
// The last is for a row the queue had to try again, half a minute later.
const sheetRefreshDelays = [5_000, 20_000, 60_000];

export function refreshSheetsAfterSave(
  queryClient: QueryClient,
  clientId: string,
  employeeIds: string[]
) {
  const sheets = new Set<unknown>(
    employeeIds.map((id) => getGetTrainingSheetsQueryKey(clientId, id)[0])
  );
  for (const delay of sheetRefreshDelays) {
    setTimeout(
      () =>
        void queryClient.invalidateQueries({
          predicate: ({ queryKey: [key] }) => sheets.has(key),
        }),
      delay
    );
  }
}

// The generated key of a POST starts with its method; what is out of date is found by the path.
export const trainingProposalKey = (clientId: string, body: TrainingProposalRequest) =>
  [getGetTrainingProposalUrl(clientId), body] as const;

const pageParams = (page: number) =>
  ({ page, pageSize: maxPageSize, sort: 'name', order: 'asc' }) as const;

// Page after page: a training may gather more people than one page holds.
export function useCurrentEmployees(clientId: string) {
  const { request, ready, key } = useApi();
  return useQuery({
    queryKey: key([...getListEmployeesQueryKey(clientId), 'every-current']),
    enabled: ready,
    queryFn: async ({ signal }) => {
      const items: CurrentEmployee[] = [];
      for (let page = 1; ; page += 1) {
        const response = await listEmployees(clientId, pageParams(page), {
          ...request,
          signal,
        });
        items.push(...response.items);
        if (response.items.length === 0 || items.length >= response.total) return items;
      }
    },
  });
}
