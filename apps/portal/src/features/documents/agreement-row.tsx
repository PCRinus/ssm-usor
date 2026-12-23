import { useLingui } from '@lingui/react/macro';
import { FileText } from 'lucide-react';

import { DocumentRow } from '@/components/document-opening';
import {
  ownAgreementReading,
  useOwnAgreementOpening,
  useOwnAgreementText,
} from '@/features/signing/own-agreement';
import type { OwnAgreementState } from '@/features/signing/signing-items';

export function AgreementRow({
  participantId,
  state,
}: {
  participantId: string;
  state: OwnAgreementState;
}) {
  const { t } = useLingui();
  const agreementText = useOwnAgreementText(state);
  const opening = useOwnAgreementOpening(participantId, state);
  const { canSign, first } = ownAgreementReading(state);
  return (
    <DocumentRow
      opening={opening}
      testId="documents-agreement"
      icon={FileText}
      title={t`Actul adițional`}
      description={
        <>
          {t`Semnarea electronică`}
          {!(canSign && first) && <span className="block">{agreementText}</span>}
        </>
      }
      {...(canSign && { state: { text: t`De semnat`, tone: 'warning' as const } })}
    />
  );
}
