import { Trans } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { saveFile } from '@ssm-usor/ui/lib/save-file';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Download, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { getPortalEmployeeArchive } from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApiRequest } from '@/lib/request';

type ArchiveFailure = 'too_large' | 'generic';

export function ArchiveDownload({
  participantId,
  employeeName,
  className,
}: {
  participantId: string;
  employeeName: string;
  className?: string;
}) {
  const apiRequest = useApiRequest();
  const [downloading, setDownloading] = useState(false);
  const [failure, setFailure] = useState<ArchiveFailure | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function download() {
    if (downloading) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setDownloading(true);
    setFailure(null);
    try {
      const file = await getPortalEmployeeArchive(participantId, {
        ...apiRequest,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      saveFile(file, file instanceof File ? file.name : `${employeeName} - documente.zip`);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setFailure(apiErrorReason(cause) === 'archive_too_large' ? 'too_large' : 'generic');
      }
    } finally {
      if (!controller.signal.aborted) setDownloading(false);
    }
  }

  return (
    <div className={cn('grid gap-2.5', className)}>
      <Button
        type="button"
        variant="secondary"
        data-replay-copy
        data-testid="documents-download-all"
        className="h-12 w-full border border-input text-base lg:min-w-45"
        disabled={downloading}
        onClick={() => void download()}
      >
        {downloading ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : (
          <Download aria-hidden="true" />
        )}
        {downloading ? <Trans>Pregătim fișierul…</Trans> : <Trans>Descarcă tot</Trans>}
      </Button>
      {failure && (
        <Notice variant="destructive" data-testid="documents-download-error">
          <span data-replay-copy>
            {failure === 'too_large' ? (
              <Trans>
                Arhiva e prea mare pentru o singură descărcare. Cere documentele angajatorului.
              </Trans>
            ) : (
              <Trans>Nu am putut pregăti fișierul. Încearcă din nou.</Trans>
            )}
          </span>
        </Notice>
      )}
    </div>
  );
}
