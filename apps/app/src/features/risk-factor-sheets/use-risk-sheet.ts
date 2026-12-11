import type { RiskSheetResponse, UpdateRiskSheetRequest } from '@ssm-usor/contracts';
import { useState } from 'react';

import {
  acceptRiskSheetSuggestion,
  dismissRiskSheetSuggestion,
  getGetDocumentReadinessQueryKey,
  getGetRiskFactorSheetQueryKey,
  getListJobPositionsQueryKey,
  updateRiskFactorSheet,
  useGetRiskFactorSheet,
} from '@/api/generated/api';
import { apiErrorReason, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { useSavedToast } from '@/features/missing-data/saved-toast';
import { commonFailure } from '@/lib/api-errors';

const fallback = 'Nu am putut salva fișa. Verifică conexiunea și încearcă din nou.';

export function riskSheetFailure(cause: unknown) {
  if (!(cause instanceof ApiHttpError)) return fallback;
  if (apiErrorReason(cause) === 'client_archived') {
    return 'Clientul este arhivat; fișele lui nu se mai schimbă.';
  }
  if (cause.status === 404) return 'Postul nu mai există la acest client; reîncarcă pagina.';
  return commonFailure(cause) ?? fallback;
}

export function useRiskSheet(clientId: string, jobPositionId: string) {
  const { request, key, queryClient, ready } = useApi();
  const queryKey = key(getGetRiskFactorSheetQueryKey(clientId, jobPositionId));
  const sheet = useGetRiskFactorSheet(clientId, jobPositionId, {
    request,
    query: { queryKey, enabled: ready },
  });
  const savedToast = useSavedToast();
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  async function run(
    action: string,
    call: () => Promise<RiskSheetResponse>,
    message: string | null,
    { rethrow = false } = {}
  ) {
    setFailure(null);
    setPending(action);
    try {
      queryClient.setQueryData(queryKey, await call());
      if (message) savedToast(message);
    } catch (cause) {
      if (!rethrow) setFailure(riskSheetFailure(cause));
      await queryClient.invalidateQueries({ queryKey });
      if (rethrow) throw cause;
    } finally {
      setPending(null);
      // The posts list counts each post's missing answers, and document 14 waits on them.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListJobPositionsQueryKey(clientId) }),
        queryClient.invalidateQueries({ queryKey: getGetDocumentReadinessQueryKey(clientId) }),
      ]);
    }
  }

  return {
    sheet,
    pending,
    failure,
    save: (answers: UpdateRiskSheetRequest, message = 'Fișa a fost salvată.') =>
      run('save', () => updateRiskFactorSheet(clientId, jobPositionId, answers, request), message, {
        rethrow: true,
      }),
    accept: (suggestionId: string, { rethrow = false } = {}) =>
      run(
        `accept:${suggestionId}`,
        () => acceptRiskSheetSuggestion(clientId, jobPositionId, suggestionId, request),
        'Sugestia a fost adăugată în fișă.',
        { rethrow }
      ),
    dismiss: (suggestionId: string, { rethrow = false } = {}) =>
      run(
        `dismiss:${suggestionId}`,
        () => dismissRiskSheetSuggestion(clientId, jobPositionId, suggestionId, request),
        null,
        { rethrow }
      ),
  };
}

export type RiskSheetState = ReturnType<typeof useRiskSheet>;
