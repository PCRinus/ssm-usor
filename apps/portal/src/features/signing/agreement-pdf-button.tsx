import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { fileAddress, openAddress, useFileLink } from '@ssm-usor/api-http/file-link';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { openPreview, PreviewBlockedError } from '@ssm-usor/ui/lib/save-file';
import { cn } from '@ssm-usor/ui/lib/utils';
import { FileText, LoaderCircle } from 'lucide-react';
import { useState } from 'react';

import {
  getPortalEmployeeSigningAgreement,
  getPortalEmployeeSigningAgreementLink,
  getPortalSigningAgreement,
  getPortalSigningAgreementLink,
} from '@/api/generated/api';
import { FileLinkButton } from '@/components/file-link-button';
import {
  isAdministrator,
  type Participation,
} from '@/features/participation/participation-context';
import { useApiRequest } from '@/lib/request';

// Unsigned agreements are drawn up on demand, so only signed agreements have a stored link.
export function AgreementPdfButton({
  participation,
  employeeId,
  signedAt,
  lazy = false,
  className,
}: {
  participation: Participation;
  employeeId: string;
  signedAt?: string | null;
  lazy?: boolean;
  className?: string;
}) {
  const stored = Boolean(signedAt);
  if (stored && !lazy) {
    return (
      <EagerAgreementPdfButton
        participation={participation}
        employeeId={employeeId}
        signedAt={signedAt!}
        className={className}
      />
    );
  }
  return (
    <OnDemandAgreementPdfButton
      participation={participation}
      employeeId={employeeId}
      stored={stored}
      className={className}
    />
  );
}

function EagerAgreementPdfButton({
  participation,
  employeeId,
  signedAt,
  className,
}: {
  participation: Participation;
  employeeId: string;
  signedAt: string;
  className?: string;
}) {
  const apiRequest = useApiRequest();
  const administrator = isAdministrator(participation);
  const link = useFileLink({
    queryKey: ['signing-agreement-link', participation.participantId, employeeId, signedAt],
    load: (signal) =>
      administrator
        ? getPortalEmployeeSigningAgreementLink(participation.participantId, employeeId, {
            ...apiRequest,
            signal,
          })
        : getPortalSigningAgreementLink(participation.participantId, { ...apiRequest, signal }),
    enabled: true,
    apiRequest,
    disposition: 'inline',
  });

  return (
    <FileLinkButton
      variant="outline"
      data-replay-copy
      data-testid="agreement-pdf"
      className={cn('h-10 w-fit', className)}
      link={link}
    >
      <FileText aria-hidden="true" />
      <Trans>Deschide PDF</Trans>
    </FileLinkButton>
  );
}

function OnDemandAgreementPdfButton({
  participation,
  employeeId,
  stored,
  className,
}: {
  participation: Participation;
  employeeId: string;
  stored: boolean;
  className?: string;
}) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<MessageDescriptor | null>(null);
  const administrator = isAdministrator(participation);
  const load = () =>
    administrator
      ? getPortalEmployeeSigningAgreement(participation.participantId, employeeId, apiRequest)
      : getPortalSigningAgreement(participation.participantId, apiRequest);

  async function open() {
    setBusy(true);
    setFailure(null);
    try {
      if (stored) {
        const link = administrator
          ? await getPortalEmployeeSigningAgreementLink(
              participation.participantId,
              employeeId,
              apiRequest
            )
          : await getPortalSigningAgreementLink(participation.participantId, apiRequest);
        openAddress(fileAddress(apiRequest.baseUrl, link, 'inline'), 'inline');
      } else {
        await openPreview(load, {
          title: t`Actul adițional privind semnarea electronică`,
          pending: t`Se pregătește documentul…`,
        });
      }
    } catch (cause) {
      setFailure(
        cause instanceof PreviewBlockedError
          ? msg`Browserul a blocat fereastra nouă. Permite ferestrele noi pentru portal.`
          : msg`Nu am putut deschide documentul. Încearcă din nou.`
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn('grid gap-1.5', className)}>
      <Button
        type="button"
        variant="outline"
        data-replay-copy
        data-testid="agreement-pdf"
        className="h-10 w-fit"
        disabled={busy}
        onClick={() => void open()}
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : (
          <FileText aria-hidden="true" />
        )}
        <Trans>Deschide PDF</Trans>
      </Button>
      {failure && (
        <Notice variant="destructive">
          <span data-replay-copy>{i18n._(failure)}</span>
        </Notice>
      )}
    </div>
  );
}
