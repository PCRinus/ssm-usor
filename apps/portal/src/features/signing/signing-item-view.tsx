import { Trans, useLingui } from '@lingui/react/macro';
import { useFileLink } from '@ssm-usor/api-http/file-link';
import { Button, buttonVariants } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { LoaderCircle } from 'lucide-react';
import { useId, useState } from 'react';

import { getPortalEmployeeSigningAgreementLink, getPortalTestSheetLink } from '@/api/generated/api';
import { OpeningFailure, OpeningTrigger } from '@/components/document-opening';
import type { DocumentOpening } from '@/components/use-preview';
import type { Participation } from '@/features/participation/participation-context';
import { useFormatDuration } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

import { useOwnAgreementPreview } from './own-agreement';
import { useRequestDocument } from './request-document';
import type { AgreementItem, PortalSignatureRequest, SigningItem } from './signing-items';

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
    return item.party === 'employer' ? (
      <EmployerAgreement participantId={participation.participantId} item={item} />
    ) : (
      <OwnAgreement participantId={participation.participantId} />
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

function ViewDocument({
  opening,
  label,
  testId,
}: {
  opening: DocumentOpening;
  label: string;
  testId: string;
}) {
  return (
    <>
      <OpeningTrigger
        opening={opening}
        label={label}
        testId={testId}
        className={cn(buttonVariants({ variant: 'link' }), viewClass)}
      >
        {opening.kind === 'drawn' && opening.busy ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : (
          <Trans>Vezi</Trans>
        )}
      </OpeningTrigger>
      <OpeningFailure opening={opening} className="col-span-full px-4 pb-3" />
    </>
  );
}

function OwnAgreement({ participantId }: { participantId: string }) {
  const { t } = useLingui();
  const opening = useOwnAgreementPreview(participantId);
  return <ViewDocument opening={opening} label={t`Vezi actul adițional`} testId="agreement-pdf" />;
}

function EmployerAgreement({
  participantId,
  item: { employeeId, employeeName, employeeSignedAt },
}: {
  participantId: string;
  item: Extract<AgreementItem, { party: 'employer' }>;
}) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const link = useFileLink({
    queryKey: ['signing-agreement-link', participantId, employeeId, employeeSignedAt],
    load: (signal) =>
      getPortalEmployeeSigningAgreementLink(participantId, employeeId, { ...apiRequest, signal }),
    apiRequest,
    disposition: 'inline',
  });
  return (
    <ViewDocument
      opening={{ kind: 'link', link }}
      label={t`Vezi actul adițional: ${employeeName}`}
      testId="agreement-pdf"
    />
  );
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
  return <ViewDocument opening={{ kind: 'link', link }} label={label} testId="signing-item-view" />;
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
