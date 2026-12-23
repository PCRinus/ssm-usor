import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { useFileLink } from '@ssm-usor/api-http/file-link';
import { testErrorReasons } from '@ssm-usor/contracts';
import { useQueryClient } from '@tanstack/react-query';

import {
  getPortalTestSheet,
  getPortalTestSheetLink,
  type PortalTestsResponse,
} from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { type DocumentOpening, usePreview } from '@/components/use-preview';
import { invalidateSigningQueries } from '@/features/signing/signing-items';
import { testSheetTitleMessage } from '@/lib/labels';
import { useApiRequest } from '@/lib/request';

export type TestResult = PortalTestsResponse['ssm']['results'][number];

const failureOf = (cause: unknown) =>
  apiErrorReason(cause) === testErrorReasons.testSheetNotAvailable
    ? msg`Fișa de test nu este gata încă. Încearcă din nou peste câteva minute.`
    : msg`Nu am putut deschide fișa de test. Verifică conexiunea la internet și încearcă din nou.`;

export function useTestSheetOpening(participantId: string, result: TestResult): DocumentOpening {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const queryClient = useQueryClient();
  // A signature writes a new version of the sheet: the slots in the key fetch its link anew.
  const link = useFileLink({
    queryKey: [
      'test-sheet-link',
      participantId,
      result.id,
      result.sheet.signed.trainee,
      result.sheet.signed.examiner,
    ],
    load: (signal) => getPortalTestSheetLink(participantId, result.id, { ...apiRequest, signal }),
    enabled: result.sheet.available,
    apiRequest,
    disposition: 'inline',
  });
  const preview = usePreview({
    load: () => getPortalTestSheet(participantId, result.id, apiRequest),
    title: i18n._(testSheetTitleMessage(result.domain, result.test)),
    pending: t`Se pregătește fișa…`,
    failureOf,
    // Opening draws up the sheet the pass could not and requests its signatures.
    onOpened: () => void invalidateSigningQueries(queryClient),
  });
  return result.sheet.available ? { kind: 'link', link } : preview;
}
