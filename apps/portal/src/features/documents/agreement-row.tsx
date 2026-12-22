import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { useFileLink } from '@ssm-usor/api-http/file-link';
import { FileText } from 'lucide-react';

import { getPortalSigningAgreement, getPortalSigningAgreementLink } from '@/api/generated/api';
import { DocumentRow } from '@/components/document-opening';
import { usePreview } from '@/components/use-preview';
import { ownAgreementReading, useOwnAgreementText } from '@/features/signing/own-agreement';
import type { OwnAgreementState } from '@/features/signing/signing-items';
import { useApiRequest } from '@/lib/request';

export function AgreementRow({
  participantId,
  state,
}: {
  participantId: string;
  state: OwnAgreementState;
}) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const agreementText = useOwnAgreementText();
  const { canSign, readable, signedAt } = ownAgreementReading(state);
  const link = useFileLink({
    queryKey: ['signing-agreement-link', participantId, 'own', signedAt],
    load: (signal) => getPortalSigningAgreementLink(participantId, { ...apiRequest, signal }),
    enabled: signedAt !== null,
    apiRequest,
    disposition: 'inline',
  });
  const preview = usePreview({
    load: () => getPortalSigningAgreement(participantId, apiRequest),
    title: t`Actul adițional privind semnarea electronică`,
    pending: t`Se pregătește documentul…`,
    failureOf: () => msg`Nu am putut deschide documentul. Încearcă din nou.`,
  });
  // A first agreement that waits says so in its state alone.
  const waitsForFirst = canSign && signedAt === null;
  return (
    <DocumentRow
      opening={!readable ? null : signedAt === null ? preview : { kind: 'link', link }}
      testId="documents-agreement"
      icon={FileText}
      title={t`Actul adițional`}
      description={
        <>
          {t`Semnarea electronică`}
          {!waitsForFirst && <span className="block">{agreementText(state)}</span>}
        </>
      }
      {...(canSign && { state: { text: t`De semnat`, tone: 'warning' as const } })}
    />
  );
}
