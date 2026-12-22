import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { type FileLink, useFileLink } from '@ssm-usor/api-http/file-link';
import type { TrainingDomain } from '@ssm-usor/contracts';

import type { PortalTrainingSheetsResponse } from '@/api/generated/api';
import { apiErrorReason, ApiHttpError } from '@/api/http';
import { type DocumentOpening, usePreview } from '@/components/use-preview';
import { trainingDomainMessages } from '@/lib/labels';
import { useApiRequest } from '@/lib/request';

function failureOf(cause: unknown) {
  const reason = apiErrorReason(cause);
  if (reason === 'missing_sheet_data') {
    return msg`Fișa nu poate fi întocmită încă: lipsesc date pe care le completează specialistul.`;
  }
  if (reason === 'pdf_unavailable') {
    return msg`Fișa nu poate fi pregătită acum. Încearcă din nou peste câteva minute.`;
  }
  return msg`Nu am putut deschide fișa. Verifică conexiunea la internet și încearcă din nou.`;
}

// A sheet with continuation sheets comes as one merged copy to read.
type LoadSheet = (domain: TrainingDomain) => Promise<Blob>;

// Only a stored sheet has a link; a sheet drawn up on the spot and the merged reading copy come
// through `LoadSheet`.
type LoadSheetLink = (
  domain: TrainingDomain,
  sequence: number,
  signal: AbortSignal
) => Promise<FileLink>;

// The query cache outlives a page: an administrator sees several employees' sheets, and without
// whose sheet it is in the key, one employee's link would stand in for another's.
type SheetLinks = { loadLink: LoadSheetLink; linkScope: readonly string[] };

export type SheetAccess = SheetLinks & {
  sheets: PortalTrainingSheetsResponse | undefined;
  loadSheet: LoadSheet;
  onStale: () => void;
};

export function useStoredSheetLink(
  domain: TrainingDomain,
  sequence: number | null,
  { sheets, loadLink, linkScope }: SheetAccess
) {
  const apiRequest = useApiRequest();
  return useFileLink({
    queryKey: [
      'training-sheet-link',
      ...linkScope,
      domain,
      sequence,
      sequence === null ? null : sheets?.[domain].versions[sequence],
    ],
    load: (signal) => loadLink(domain, sequence ?? 0, signal),
    enabled: sequence !== null,
    apiRequest,
    disposition: 'inline',
  });
}

export function useSheetOpening(domain: TrainingDomain, access: SheetAccess): DocumentOpening {
  const { t, i18n } = useLingui();
  const sheet = access.sheets?.[domain];
  const sequence =
    sheet?.ready && sheet.stored && sheet.sequences.length === 1 ? sheet.sequences[0]! : null;
  const label = i18n._(trainingDomainMessages[domain]);
  const link = useStoredSheetLink(domain, sequence, access);
  const preview = usePreview({
    load: () =>
      access.loadSheet(domain).catch((cause: unknown) => {
        // The sheet turned out not ready when opened, so the readiness shown was stale.
        if (cause instanceof ApiHttpError && cause.status === 409) access.onStale();
        throw cause;
      }),
    title: t`Fișa individuală ${label}`,
    pending: t`Se pregătește fișa…`,
    failureOf,
  });
  return sequence === null ? preview : { kind: 'link', link };
}
