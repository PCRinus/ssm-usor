import { organizationExportErrorReasons } from '@ssm-usor/contracts';

import {
  getGetCurrentOrganizationExportQueryKey,
  getOrganizationExportDownload,
  useCreateOrganizationExport,
  useGetCurrentOrganizationExport,
} from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApi } from '@/api/use-api';
import { wordingRefusalHere } from '@/features/impersonation/refusal';

export const exportPollMs = 10_000;

export function useCurrentOrganizationExport() {
  const { request, ready, key } = useApi();
  return useGetCurrentOrganizationExport({
    request,
    query: {
      queryKey: key(getGetCurrentOrganizationExportQueryKey()),
      enabled: ready,
      staleTime: 0,
      refetchInterval: (query) =>
        query.state.data?.archive?.state === 'preparing' ? exportPollMs : false,
    },
  });
}

export function useRequestOrganizationExport() {
  const { request, queryClient, key } = useApi();
  const currentKey = key(getGetCurrentOrganizationExportQueryKey());
  return useCreateOrganizationExport({
    request: wordingRefusalHere(request),
    mutation: {
      onSuccess: (response) => {
        queryClient.setQueryData(currentKey, response);
      },
      onError: (error) => {
        if (apiErrorReason(error) === organizationExportErrorReasons.inProgress) {
          void queryClient.invalidateQueries({ queryKey: currentKey });
        }
      },
    },
  });
}

export function useDownloadOrganizationExport() {
  const { request, queryClient, key } = useApi();
  const currentKey = key(getGetCurrentOrganizationExportQueryKey());

  return async (exportId: string) => {
    try {
      return await getOrganizationExportDownload(exportId, wordingRefusalHere(request));
    } catch (cause) {
      const reason = apiErrorReason(cause);
      if (
        reason === organizationExportErrorReasons.expired ||
        reason === organizationExportErrorReasons.notReady
      ) {
        await queryClient.invalidateQueries({ queryKey: currentKey });
      }
      throw cause;
    }
  };
}
