import { Trans, useLingui } from '@lingui/react/macro';
import { fileAddress } from '@ssm-usor/api-http/file-link';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { FileText, LoaderCircle } from 'lucide-react';
import { useState } from 'react';

import { getPortalEmployeeSigningAgreementLink } from '@/api/generated/api';
import { useApiRequest } from '@/lib/request';

/** Asks for the link on the click: the page lists every worker's agreement. */
export function AgreementPdfButton({
  participantId,
  employeeId,
}: {
  participantId: string;
  employeeId: string;
}) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function open() {
    setBusy(true);
    setFailed(false);
    let tab: Window | null = null;
    try {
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
      const link = await getPortalEmployeeSigningAgreementLink(
        participantId,
        employeeId,
        apiRequest
      );
      const address = fileAddress(apiRequest.baseUrl, link, 'inline');
      if (tab) {
        tab.location.replace(address);
      } else {
        window.location.assign(address);
      }
    } catch {
      tab?.close();
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-1.5">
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
      {failed && (
        <Notice variant="destructive">
          <span data-replay-copy>
            <Trans>Nu am putut deschide documentul. Încearcă din nou.</Trans>
          </span>
        </Notice>
      )}
    </div>
  );
}
