import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { useFileLink } from '@ssm-usor/api-http/file-link';
import { FileText } from 'lucide-react';

import {
  getPortalAccidentDocumentLink,
  type PortalAccidentDocumentList,
} from '@/api/generated/api';
import { DocumentRow } from '@/components/document-opening';
import { Rows, Section } from '@/components/rows';
import { romanianDayOf, useFormatDate } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

type AccidentCase = PortalAccidentDocumentList['items'][number];
type AccidentDocument = AccidentCase['documents'][number];

const documentNames: Record<AccidentDocument['kind'], MessageDescriptor> = {
  statement: msg`Declarația ta`,
  investigation_report: msg`Procesul-verbal de cercetare`,
  fiam: msg`Formularul de înregistrare (FIAM)`,
};

export function AccidentSection({
  participantId,
  accident,
}: {
  participantId: string;
  accident: AccidentCase;
}) {
  const { t } = useLingui();
  const formatDate = useFormatDate();
  const day = formatDate(romanianDayOf(accident.occurredAt));
  return (
    <Section title={t`Accidentul din ${day}`} replayCopy={false} testId="documents-accident">
      <Rows>
        {accident.documents.map((document) => (
          <AccidentRow key={document.id} participantId={participantId} document={document} />
        ))}
      </Rows>
    </Section>
  );
}

function AccidentRow({
  participantId,
  document,
}: {
  participantId: string;
  document: AccidentDocument;
}) {
  const { i18n } = useLingui();
  const apiRequest = useApiRequest();
  const title = i18n._(documentNames[document.kind]);
  const link = useFileLink({
    queryKey: ['accident-document-link', participantId, document.id],
    load: (signal) =>
      getPortalAccidentDocumentLink(participantId, document.id, { ...apiRequest, signal }),
    apiRequest,
    disposition: 'inline',
  });
  return (
    <DocumentRow
      opening={{ kind: 'link', link }}
      testId="documents-accident-document"
      icon={FileText}
      title={document.statementNumber ? `${title} ${document.statementNumber}` : title}
    />
  );
}
