import { useLingui } from '@lingui/react/macro';
import {
  importErrorReasons,
  type PortalStatementIdRead,
  statementIdReadErrorReasons,
  statementIdReadLimits,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Camera, LoaderCircle } from 'lucide-react';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';

import { readPortalStatementId } from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useApiRequest } from '@/lib/request';

export type StatementIdReadFields = PortalStatementIdRead;

export type StatementIdPhotoProps = {
  participantId: string;
  statementId: string;
  beforeRead?: () => Promise<boolean>;
  onRead: (fields: StatementIdReadFields, photo: File) => void;
};

export function StatementIdPhoto(props: StatementIdPhotoProps) {
  return <PhotoReader key={`${props.participantId}:${props.statementId}`} {...props} />;
}

function PhotoReader({ participantId, statementId, beforeRead, onRead }: StatementIdPhotoProps) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<
    'tooLarge' | 'unavailable' | 'unreadable' | 'limitReached' | null
  >(null);

  useEffect(() => () => pending.current?.abort(), []);

  async function readPhoto(event: ChangeEvent<HTMLInputElement>) {
    const photo = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!photo || pending.current) return;
    if (photo.size > statementIdReadLimits.maxBytes) {
      setError('tooLarge');
      return;
    }

    const controller = new AbortController();
    pending.current = controller;
    setError(null);
    setBusy(true);
    try {
      const ready = await beforeRead?.();
      if (controller.signal.aborted) return;
      if (ready === false) {
        setError('unavailable');
        return;
      }
      const result = await readPortalStatementId(participantId, statementId, photo, {
        ...apiRequest,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) onRead(result, photo);
    } catch (failure) {
      if (controller.signal.aborted) return;
      const reason = apiErrorReason(failure);
      if (reason === statementIdReadErrorReasons.tooLarge) setError('tooLarge');
      else if (reason === statementIdReadErrorReasons.limitReached) setError('limitReached');
      else if (
        reason === importErrorReasons.creditsInsufficient ||
        reason === statementIdReadErrorReasons.unavailable
      ) {
        setError('unavailable');
      } else setError('unreadable');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const errors = {
    limitReached: t`Ai folosit toate încercările. Completează datele de mână.`,
    tooLarge: t`Fotografia este prea mare. Completează datele manual.`,
    unavailable: t`Citirea nu este disponibilă. Completează datele manual.`,
    unreadable: t`Nu am putut citi buletinul. Completează datele manual.`,
  };

  return (
    <div>
      <input
        ref={input}
        type="file"
        accept={[...statementIdReadLimits.mimeTypes, '.heic', '.heif'].join(',')}
        capture="environment"
        hidden
        onChange={readPhoto}
        aria-label={t`Fotografia buletinului`}
      />
      <Button
        type="button"
        variant="secondary"
        className="max-sm:w-full"
        disabled={busy}
        aria-busy={busy}
        onClick={() => input.current?.click()}
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />
        ) : (
          <Camera aria-hidden="true" />
        )}
        {busy ? t`Se citește buletinul…` : t`Fotografiază buletinul`}
      </Button>
      <p role="status" className="text-muted-foreground text-sm [&:not(:empty)]:mt-2">
        {error && errors[error]}
      </p>
    </div>
  );
}
