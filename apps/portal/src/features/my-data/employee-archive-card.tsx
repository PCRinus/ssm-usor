import { Trans } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { saveFile } from '@ssm-usor/ui/lib/save-file';
import { Download, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { getPortalEmployeeArchive, useListPortalAccidentDocuments } from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { cardClass } from '@/components/page';
import { useApiRequest } from '@/lib/request';

type ArchiveFailure = 'too_large' | 'generic';

export function EmployeeArchiveCard({
  participantId,
  employeeName,
}: {
  participantId: string;
  employeeName: string;
}) {
  const apiRequest = useApiRequest();
  const accidentDocuments = useListPortalAccidentDocuments(participantId, {
    request: apiRequest,
  });
  const [downloading, setDownloading] = useState(false);
  const [failure, setFailure] = useState<ArchiveFailure | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const hasAccidentDocuments = (accidentDocuments.data?.items.length ?? 0) > 0;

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
    <section
      aria-labelledby="my-data-archive-title"
      data-testid="my-data-archive"
      className={`${cardClass} grid gap-3 px-4 py-4 sm:gap-3.5 sm:px-5.5 sm:py-5`}
    >
      <div className="grid gap-1">
        <h2
          data-replay-copy
          id="my-data-archive-title"
          className="text-[0.9375rem] font-semibold sm:text-base"
        >
          <Trans>Documentele și datele tale</Trans>
        </h2>
        <p data-replay-copy className="text-[0.8125rem] leading-relaxed text-muted-foreground">
          <Trans>Fișe, act adițional și rezultate la teste.</Trans>
        </p>
        {hasAccidentDocuments && (
          <p
            data-replay-copy
            data-testid="my-data-archive-accident"
            className="text-[0.8125rem] leading-relaxed text-muted-foreground"
          >
            <Trans>Accident — proces-verbal, FIAM și declarația ta.</Trans>
          </p>
        )}
      </div>
      <Button
        type="button"
        data-replay-copy
        data-testid="my-data-archive-download"
        className="h-11 w-full"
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
        <Notice variant="destructive" data-testid="my-data-archive-error">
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
    </section>
  );
}
