import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { fileAddress, useFileLink } from '@ssm-usor/api-http/file-link';
import type { SigningAgreementParty } from '@ssm-usor/contracts';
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
import type { Participation } from '@/features/participation/participation-context';
import { newTabBlockedMessage } from '@/lib/messages';
import { useApiRequest } from '@/lib/request';

// Unsigned agreements are drawn up on demand, so only signed agreements have a stored link.
export function AgreementPdfButton({
  participation,
  party,
  employeeId,
  signedAt,
  lazy = false,
  className,
  viewLabel,
}: {
  participation: Participation;
  // An administrator who is also a worker reads their own agreement as the worker: only that
  // side shows the newer text before it is signed.
  party: SigningAgreementParty;
  employeeId: string;
  signedAt?: string | null;
  lazy?: boolean;
  className?: string;
  /** In a row of the list to sign it only says „Vezi”, and this names the document it opens. */
  viewLabel?: string;
}) {
  const stored = Boolean(signedAt);
  if (stored && !lazy) {
    return (
      <EagerAgreementPdfButton
        participation={participation}
        party={party}
        employeeId={employeeId}
        signedAt={signedAt!}
        className={className}
        viewLabel={viewLabel}
      />
    );
  }
  return (
    <OnDemandAgreementPdfButton
      participation={participation}
      party={party}
      employeeId={employeeId}
      stored={stored}
      className={className}
      viewLabel={viewLabel}
    />
  );
}

function EagerAgreementPdfButton({
  participation,
  party,
  employeeId,
  signedAt,
  className,
  viewLabel,
}: {
  participation: Participation;
  party: SigningAgreementParty;
  employeeId: string;
  signedAt: string;
  className?: string;
  viewLabel?: string;
}) {
  const apiRequest = useApiRequest();
  const link = useFileLink({
    queryKey: ['signing-agreement-link', participation.participantId, employeeId, signedAt],
    load: (signal) =>
      party === 'employer'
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
      variant={viewLabel ? 'link' : 'outline'}
      data-replay-copy
      data-testid="agreement-pdf"
      aria-label={viewLabel}
      className={cn(!viewLabel && 'h-10 w-fit', className)}
      link={link}
    >
      <PdfButtonText view={Boolean(viewLabel)} />
    </FileLinkButton>
  );
}

function OnDemandAgreementPdfButton({
  participation,
  party,
  employeeId,
  stored,
  className,
  viewLabel,
}: {
  participation: Participation;
  party: SigningAgreementParty;
  employeeId: string;
  stored: boolean;
  className?: string;
  viewLabel?: string;
}) {
  const { t, i18n } = useLingui();
  const apiRequest = useApiRequest();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<MessageDescriptor | null>(null);
  const load = () =>
    party === 'employer'
      ? getPortalEmployeeSigningAgreement(participation.participantId, employeeId, apiRequest)
      : getPortalSigningAgreement(participation.participantId, apiRequest);

  async function open() {
    setBusy(true);
    setFailure(null);
    let tab: Window | null = null;
    try {
      if (stored) {
        // Open the tab before the first await so Safari/iOS keeps the click gesture.
        tab = window.open('', '_blank');
        if (tab?.document) {
          const pending = t`Se pregătește documentul…`.replace(
            /[&<>]/g,
            (character) => `&#${character.charCodeAt(0)};`
          );
          tab.document.write(
            '<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light dark">' +
              `<p style="font:16px system-ui,sans-serif;margin:2rem;opacity:.7">${pending}</p>`
          );
          tab.document.close();
          tab.document.title = t`Actul adițional privind semnarea electronică`;
        }
        const link =
          party === 'employer'
            ? await getPortalEmployeeSigningAgreementLink(
                participation.participantId,
                employeeId,
                apiRequest
              )
            : await getPortalSigningAgreementLink(participation.participantId, apiRequest);
        const address = fileAddress(apiRequest.baseUrl, link, 'inline');
        if (tab) {
          tab.location.replace(address);
        } else {
          window.location.assign(address);
        }
      } else {
        await openPreview(load, {
          title: t`Actul adițional privind semnarea electronică`,
          pending: t`Se pregătește documentul…`,
        });
      }
    } catch (cause) {
      tab?.close();
      setFailure(
        cause instanceof PreviewBlockedError
          ? newTabBlockedMessage
          : msg`Nu am putut deschide documentul. Încearcă din nou.`
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={viewLabel ? 'contents' : cn('grid gap-1.5', className)}>
      <Button
        type="button"
        variant={viewLabel ? 'link' : 'outline'}
        data-replay-copy
        data-testid="agreement-pdf"
        aria-label={viewLabel}
        className={viewLabel ? className : 'h-10 w-fit'}
        disabled={busy}
        onClick={() => void open()}
      >
        <PdfButtonText view={Boolean(viewLabel)} busy={busy} />
      </Button>
      {failure && (
        <Notice variant="destructive" className={cn(viewLabel && 'col-span-full mr-3 mb-2')}>
          <span data-replay-copy>{i18n._(failure)}</span>
        </Notice>
      )}
    </div>
  );
}

function PdfButtonText({ view, busy = false }: { view: boolean; busy?: boolean }) {
  const spinner = <LoaderCircle aria-hidden="true" className="animate-spin" />;
  if (view) return busy ? spinner : <Trans>Vezi</Trans>;
  return (
    <>
      {busy ? spinner : <FileText aria-hidden="true" />}
      <Trans>Deschide PDF</Trans>
    </>
  );
}
