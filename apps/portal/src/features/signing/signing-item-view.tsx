import { Trans, useLingui } from '@lingui/react/macro';
import { useFileLink } from '@ssm-usor/api-http/file-link';
import { Button } from '@ssm-usor/ui/components/button';
import { useId, useState } from 'react';

import { getPortalTestSheetLink } from '@/api/generated/api';
import { FileLinkButton } from '@/components/file-link-button';
import type { Participation } from '@/features/participation/participation-context';
import { useFormatDuration } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

import { AgreementPdfButton } from './agreement-pdf-button';
import { useRequestDocument } from './request-document';
import type { PortalSignatureRequest, SigningItem } from './signing-items';

const viewClass = 'h-12 min-w-14 px-2 text-[0.9375rem] underline';

export function SigningItemView({
  item,
  participation,
}: {
  item: SigningItem;
  participation: Participation;
}) {
  const { t } = useLingui();
  const documentOf = useRequestDocument();
  if (item.kind === 'agreement') {
    return (
      <AgreementPdfButton
        participation={participation}
        party={item.party}
        employeeId={item.employeeId}
        signedAt={item.party === 'employer' ? item.employeeSignedAt : null}
        className={viewClass}
        viewLabel={
          item.party === 'employer'
            ? t`Vezi actul adițional: ${item.employeeName}`
            : t`Vezi actul adițional`
        }
      />
    );
  }
  const { request } = item;
  const { title } = documentOf(request);
  if (request.testSheet && request.employee.id === participation.employeeId) {
    return (
      <OwnTestSheet
        participantId={participation.participantId}
        resultId={request.testSheet.resultId}
        label={t`Vezi: ${title}`}
      />
    );
  }
  if (request.record || request.testSheet) return <Details request={request} title={title} />;
  return null;
}

function OwnTestSheet({
  participantId,
  resultId,
  label,
}: {
  participantId: string;
  resultId: string;
  label: string;
}) {
  const apiRequest = useApiRequest();
  const link = useFileLink({
    queryKey: ['test-sheet-link', participantId, resultId, 'to-sign'],
    load: (signal) => getPortalTestSheetLink(participantId, resultId, { ...apiRequest, signal }),
    apiRequest,
    disposition: 'inline',
  });
  return (
    <FileLinkButton
      variant="link"
      className={viewClass}
      link={link}
      aria-label={label}
      data-testid="signing-item-view"
    >
      <Trans>Vezi</Trans>
    </FileLinkButton>
  );
}

function Details({ request, title }: { request: PortalSignatureRequest; title: string }) {
  const { t } = useLingui();
  const formatDuration = useFormatDuration();
  const [open, setOpen] = useState(false);
  const id = useId();
  const { record, testSheet } = request;
  const person = record?.trainer ?? testSheet?.examiner;
  const role = record ? t`Instructor` : t`Examinator`;
  return (
    <>
      <Button
        type="button"
        variant="link"
        className={viewClass}
        data-testid="signing-item-view"
        aria-label={open ? t`Ascunde: ${title}` : t`Vezi: ${title}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {open ? <Trans>Ascunde</Trans> : <Trans>Vezi</Trans>}
      </Button>
      <div
        id={id}
        hidden={!open}
        data-testid="signing-item-details"
        className="col-span-full grid gap-2 border-t bg-muted/40 px-4 py-3 wrap-anywhere"
      >
        {record && (
          <p className="leading-relaxed whitespace-pre-line">
            {record.material ?? t`Material necompletat pe fișă`}
          </p>
        )}
        {testSheet && <p>{t`${testSheet.score} din ${testSheet.total} răspunsuri corecte.`}</p>}
        <p className="text-sm text-muted-foreground">
          {record && `${formatDuration(record.durationMinutes)}. `}
          {person &&
            (person.jobTitle
              ? t`${role}: ${person.name}, ${person.jobTitle}.`
              : t`${role}: ${person.name}.`)}
        </p>
      </div>
    </>
  );
}
