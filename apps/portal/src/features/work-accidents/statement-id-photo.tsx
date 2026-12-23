import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import {
  importErrorReasons,
  type PortalStatementIdRead,
  romanianCalendarDay,
  statementIdReadErrorReasons,
  statementIdReadLimits,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Camera, LoaderCircle } from 'lucide-react';
import { type ChangeEvent, type ReactNode, useEffect, useRef, useState } from 'react';

import { readPortalStatementId } from '@/api/generated/api';
import { apiErrorReason } from '@/api/http';
import { useFormatDate } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

export type StatementIdReadFields = PortalStatementIdRead;

export type StatementIdPhotoProps = {
  participantId: string;
  statementId: string;
  remainingReads: number;
  beforeRead?: () => Promise<boolean>;
  onRead: (fields: StatementIdReadFields, photo: File) => void;
  onLimitReached?: () => void;
  children?: ReactNode;
};

export function StatementIdPhoto(props: StatementIdPhotoProps) {
  return <PhotoReader key={`${props.participantId}:${props.statementId}`} {...props} />;
}

function PhotoReader({
  participantId,
  statementId,
  remainingReads,
  beforeRead,
  onRead,
  onLimitReached,
  children,
}: StatementIdPhotoProps) {
  const { t } = useLingui();
  const formatDate = useFormatDate();
  const apiRequest = useApiRequest();
  const input = useRef<HTMLInputElement>(null);
  const scanInput = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState(remainingReads);
  const [syncedRemaining, setSyncedRemaining] = useState(remainingReads);
  const [error, setError] = useState<
    'tooLarge' | 'unavailable' | 'unreadable' | 'limitReached' | null
  >(null);
  const [expiry, setExpiry] = useState<Pick<StatementIdReadFields, 'format' | 'expiresOn'> | null>(
    null
  );

  if (remainingReads !== syncedRemaining) {
    setSyncedRemaining(remainingReads);
    setRemaining(remainingReads);
  }

  useEffect(() => () => pending.current?.abort(), []);

  const exhausted = remaining <= 0;

  async function readPhoto(event: ChangeEvent<HTMLInputElement>) {
    const photo = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!photo || pending.current || exhausted) return;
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
      if (!controller.signal.aborted) {
        setRemaining(result.remainingReads);
        // The electronic card prints its expiry on the front only, so reading its back keeps it.
        if (result.expiresOn) setExpiry(result);
        else if (expiry?.format !== result.format) setExpiry(null);
        onRead(result, photo);
      }
    } catch (failure) {
      if (controller.signal.aborted) return;
      const reason = apiErrorReason(failure);
      if (reason === statementIdReadErrorReasons.tooLarge) setError('tooLarge');
      else if (reason === statementIdReadErrorReasons.limitReached) {
        setRemaining(0);
        setError('limitReached');
        onLimitReached?.();
      } else if (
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
    tooLarge: t`Fișierul este prea mare. Completează datele de mână.`,
    unavailable: t`Citirea nu este disponibilă. Completează datele de mână.`,
    unreadable: t`Nu am putut citi buletinul. Completează datele de mână.`,
  };
  const status = error ? errors[error] : exhausted ? errors.limitReached : null;
  const expiredOn =
    expiry?.expiresOn && expiry.expiresOn < romanianCalendarDay(new Date())
      ? expiry.expiresOn
      : null;

  return (
    <div className="grid gap-5">
      <input
        ref={input}
        type="file"
        accept={[...statementIdReadLimits.mimeTypes, '.heic', '.heif'].join(',')}
        capture="environment"
        hidden
        disabled={busy || exhausted}
        onChange={readPhoto}
        aria-label={t`Fotografia buletinului`}
      />
      <input
        ref={scanInput}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        disabled={busy || exhausted}
        onChange={readPhoto}
        aria-label={t`Buletinul scanat, ca PDF`}
      />
      <div>
        <Button
          data-replay-copy
          type="button"
          variant="secondary"
          className="h-12 w-full border border-input text-base"
          disabled={busy || exhausted}
          aria-busy={busy}
          onClick={() => input.current?.click()}
        >
          {busy ? (
            <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
          ) : (
            <Camera aria-hidden="true" className="size-5" />
          )}
          {busy ? t`Se citește buletinul…` : t`Fotografiază buletinul`}
        </Button>
        <p
          role="status"
          data-replay-copy
          className="text-sm text-muted-foreground [&:not(:empty)]:mt-2"
        >
          {status}
        </p>
        {expiredOn && (
          <p
            data-testid="statement-id-expired"
            className="mt-2 rounded-md bg-warning px-3 py-2 text-sm text-warning-foreground"
          >
            {t`Buletinul citit a expirat pe ${formatDate(expiredOn)}. Dacă ai deja unul nou, citește-l pe acela.`}
          </p>
        )}
        {!exhausted && (
          <p
            data-replay-copy
            data-testid="statement-id-reads-remaining"
            className="mt-1.5 text-sm text-muted-foreground"
          >
            {t({
              message: plural(remaining, {
                one: 'Mai ai o încercare.',
                few: 'Mai ai # încercări.',
                other: 'Mai ai # de încercări.',
              }),
            })}
          </p>
        )}
      </div>
      {children}
      {!busy && (
        <Button
          data-replay-copy
          type="button"
          variant="link"
          className="h-12 w-full text-base"
          disabled={exhausted}
          onClick={() => scanInput.current?.click()}
        >
          {t`Încarcă un PDF în schimb`}
        </Button>
      )}
    </div>
  );
}
