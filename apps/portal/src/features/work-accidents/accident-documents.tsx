import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useFileLink } from '@ssm-usor/api-http/file-link';
import { cn } from '@ssm-usor/ui/lib/utils';
import { FileDown } from 'lucide-react';

import {
  getPortalAccidentDocumentLink,
  type PortalAccidentDocumentList,
  useListPortalAccidentDocuments,
} from '@/api/generated/api';
import { FileLinkButton } from '@/components/file-link-button';
import { cardClass } from '@/components/page';
import type { Participation } from '@/features/participation/participation-context';
import { useApiRequest } from '@/lib/request';

import { eventDayOf } from './statement-values';

type AccidentDocument = PortalAccidentDocumentList['items'][number]['documents'][number];

const documentNames: Record<AccidentDocument['kind'], MessageDescriptor> = {
  statement: msg`Declarația ta`,
  investigation_report: msg`Procesul-verbal de cercetare`,
  fiam: msg`Formularul de înregistrare (FIAM)`,
};

export function AccidentDocuments({ participation }: { participation: Participation }) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const query = useListPortalAccidentDocuments(participation.participantId, {
    request: apiRequest,
    query: { enabled: participation.employeeId !== null },
  });
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby="accident-documents-title"
      data-testid="home-accident-documents"
      className="grid gap-3 sm:gap-3.5"
    >
      <h2
        id="accident-documents-title"
        className="text-lg font-semibold tracking-tight sm:text-[1.1875rem]"
      >
        <Trans>Accidente de muncă</Trans>
      </h2>
      {items.map((item) => {
        const day = eventDayOf(item.occurredAt, i18n.locale);
        return (
          <article
            key={item.caseId}
            data-testid="home-accident-case"
            className={cn(cardClass, 'grid gap-1 px-4 py-3.5 lg:px-5 lg:py-4')}
          >
            <h3 className="text-[0.9375rem] font-semibold">{t`Evenimentul din ${day}`}</h3>
            <ul className="grid divide-y">
              {item.documents.map((document) => (
                <DocumentRow
                  key={document.id}
                  participantId={participation.participantId}
                  document={document}
                />
              ))}
            </ul>
          </article>
        );
      })}
    </section>
  );
}

function DocumentRow({
  participantId,
  document,
}: {
  participantId: string;
  document: AccidentDocument;
}) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const title = i18n._(documentNames[document.kind]);
  const name = document.statementNumber ? `${title} ${document.statementNumber}` : title;
  const link = useFileLink({
    queryKey: ['accident-document-link', participantId, document.id],
    load: (signal) =>
      getPortalAccidentDocumentLink(participantId, document.id, { ...apiRequest, signal }),
    apiRequest,
    disposition: 'attachment',
  });
  return (
    <li
      data-testid="home-accident-document"
      data-kind={document.kind}
      className="flex min-h-12 items-center justify-between gap-3 py-2 first:pt-1 last:pb-0"
    >
      <span className="text-[0.9375rem]">{name}</span>
      <FileLinkButton
        variant="outline"
        data-testid="home-accident-document-download"
        className="h-10 shrink-0 px-3.5"
        aria-label={t`Descarcă ${name}`}
        link={link}
      >
        <FileDown aria-hidden="true" />
        <span aria-hidden="true" className="max-sm:hidden">
          <Trans>Descarcă</Trans>
        </span>
      </FileLinkButton>
    </li>
  );
}
