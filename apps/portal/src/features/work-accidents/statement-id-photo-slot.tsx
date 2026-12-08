import { Trans, useLingui } from '@lingui/react/macro';
import { workAccidentIdPhotoTypes } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { ImageUp } from 'lucide-react';
import { type ChangeEvent, useRef } from 'react';

export type StatementIdReadFields = {
  documentType: 'ci';
  series: string | null;
  number: string | null;
  issuer: string | null;
  issuedOn: string | null;
};

export type StatementIdPhotoSlotProps = {
  participantId: string;
  statementId: string;
  onRead: (fields: StatementIdReadFields, photo: File) => void;
  onPhoto: (photo: File) => void;
};

/**
 * Where „Fotografiază buletinul” goes once the ID read is merged:
 * `<StatementIdPhoto participantId statementId onRead />`. Until then the declarant only adds the
 * photo, and types what is on it.
 */
export function StatementIdPhotoSlot({ onPhoto }: StatementIdPhotoSlotProps) {
  const { t } = useLingui();
  const input = useRef<HTMLInputElement>(null);

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const photo = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (photo) onPhoto(photo);
  }

  return (
    <div data-testid="statement-id-photo-slot">
      <input
        ref={input}
        type="file"
        accept={workAccidentIdPhotoTypes.join(',')}
        className="sr-only"
        tabIndex={-1}
        aria-label={t`Poza actului de identitate`}
        data-testid="statement-id-photo-input"
        onChange={choose}
      />
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full bg-card"
        onClick={() => input.current?.click()}
      >
        <ImageUp aria-hidden="true" />
        <Trans>Adaugă poza actului</Trans>
      </Button>
    </div>
  );
}
