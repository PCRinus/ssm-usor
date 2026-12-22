import { useQueryClient } from '@tanstack/react-query';

import {
  getGetPortalEmployeeTrainingSheetsQueryKey,
  getGetPortalTrainingSheetsQueryKey,
  getPortalEmployeeTrainingSheet,
  getPortalEmployeeTrainingSheetLink,
  getPortalTrainingSheet,
  getPortalTrainingSheetLink,
  useGetPortalEmployeeTrainingSheets,
  useGetPortalTrainingSheets,
} from '@/api/generated/api';
import { useApiRequest } from '@/lib/request';

import type { SheetAccess } from './use-sheet-opening';

export function useOwnSheetAccess(participantId: string) {
  const apiRequest = useApiRequest();
  const queryClient = useQueryClient();
  const sheets = useGetPortalTrainingSheets(participantId, { request: apiRequest });
  const access: SheetAccess | null =
    sheets.isError || !sheets.data
      ? null
      : {
          sheets: sheets.data,
          loadSheet: (domain) =>
            getPortalTrainingSheet(participantId, domain, undefined, apiRequest),
          loadLink: (domain, sequence, signal) =>
            getPortalTrainingSheetLink(
              participantId,
              domain,
              { sequence },
              { ...apiRequest, signal }
            ),
          linkScope: [participantId],
          onStale: () =>
            void queryClient.invalidateQueries({
              queryKey: getGetPortalTrainingSheetsQueryKey(participantId),
            }),
        };
  return { access, isPending: sheets.isPending, refetch: () => void sheets.refetch() };
}

export function useEmployeeSheetAccess(participantId: string, employeeId: string) {
  const apiRequest = useApiRequest();
  const queryClient = useQueryClient();
  const sheets = useGetPortalEmployeeTrainingSheets(participantId, employeeId, {
    request: apiRequest,
  });
  const access: SheetAccess | null =
    sheets.isError || !sheets.data
      ? null
      : {
          sheets: sheets.data,
          loadSheet: (domain) =>
            getPortalEmployeeTrainingSheet(
              participantId,
              employeeId,
              domain,
              undefined,
              apiRequest
            ),
          loadLink: (domain, sequence, signal) =>
            getPortalEmployeeTrainingSheetLink(
              participantId,
              employeeId,
              domain,
              { sequence },
              { ...apiRequest, signal }
            ),
          linkScope: [participantId, employeeId],
          onStale: () =>
            void queryClient.invalidateQueries({
              queryKey: getGetPortalEmployeeTrainingSheetsQueryKey(participantId, employeeId),
            }),
        };
  return {
    access,
    isPending: sheets.isPending,
    refetch: () => void sheets.refetch(),
  };
}
