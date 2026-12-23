import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import { Link, linkOptions, Navigate } from '@tanstack/react-router';
import { ChevronDown, PenLine } from 'lucide-react';
import { useState } from 'react';

import {
  type PortalSigningAgreementsResponse,
  useListPortalSigningAgreements,
} from '@/api/generated/api';
import { BackHeader, Page, PageFailed, PageLoading } from '@/components/page';
import { rowClass, RowContent, Rows, Section } from '@/components/rows';
import {
  isAdministrator,
  type Participation,
  useParticipation,
} from '@/features/participation/participation-context';
import { romanianDayOf, useFormatDate } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

import { AgreementPdfButton } from './agreement-pdf-button';
import { documentKeyOf, useRequestDocument } from './request-document';
import { employeeNameOf } from './signing-items';
import { useFirmSignatures, useSignerNames, type WaitingSignature } from './waiting-signatures';

type AgreementItem = PortalSigningAgreementsResponse['items'][number];

export function ClientSignaturesPage() {
  const { t } = useLingui();
  const participation = useParticipation();
  if (!isAdministrator(participation)) return <Navigate to="/" replace />;
  return (
    <Page testId="client-signatures-page">
      <BackHeader to="/" backLabel={t`Înapoi la Acasă`} replayCopy title={t`Semnături`} />
      <div className="grid gap-6 lg:grid-cols-[5fr_4fr]">
        <Agreements participation={participation} />
        <PendingDocuments participantId={participation.participantId} />
      </div>
    </Page>
  );
}

const emptyClass = 'text-[0.9375rem] text-muted-foreground';

function Agreements({ participation }: { participation: Participation }) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const agreements = useListPortalSigningAgreements(participation.participantId, {
    request: apiRequest,
  });
  return (
    <Section title={t`Acte adiționale de semnat de angajator`} testId="agreements">
      {agreements.isPending ? (
        <PageLoading />
      ) : agreements.isError ? (
        <PageFailed onRetry={() => void agreements.refetch()} />
      ) : (
        <AgreementLists items={agreements.data.items} participation={participation} />
      )}
    </Section>
  );
}

function AgreementLists({
  items,
  participation,
}: {
  items: AgreementItem[];
  participation: Participation;
}) {
  const { t } = useLingui();
  const [signedOpen, setSignedOpen] = useState(false);
  const awaiting = items.filter((item) => item.awaitingEmployer);
  const signed = items.filter((item) => !item.awaitingEmployer);
  const rows = (list: AgreementItem[]) => (
    <Rows>
      {list.map((item) => (
        <AgreementRow
          key={item.employee.id}
          item={item}
          participation={participation}
          signVariant={awaiting.length > 1 ? 'secondary' : 'default'}
        />
      ))}
    </Rows>
  );
  return (
    <>
      {awaiting.length === 0 ? (
        <p data-replay-copy data-testid="agreements-none" className={emptyClass}>
          <Trans>Niciun act adițional nu așteaptă semnătura ta.</Trans>
        </p>
      ) : (
        rows(awaiting)
      )}
      {awaiting.length > 1 && (
        <Button asChild className="h-12 px-6 text-base sm:w-fit">
          <Link
            to="/semneaza"
            search={{ doar: 'acte' }}
            data-replay-copy
            data-testid="agreements-sign-all"
          >
            <PenLine aria-hidden="true" />
            {t`Semnează toate (${awaiting.length})`}
          </Link>
        </Button>
      )}
      {signed.length > 0 && (
        <details className="group" onToggle={(event) => setSignedOpen(event.currentTarget.open)}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md text-[0.9375rem] font-medium focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <span data-replay-copy>
              {t({
                message: plural(signed.length, {
                  one: 'Un act adițional semnat electronic de ambele părți',
                  few: '# acte adiționale semnate electronic de ambele părți',
                  other: '# de acte adiționale semnate electronic de ambele părți',
                }),
              })}
            </span>
            <ChevronDown
              aria-hidden="true"
              className="size-5 shrink-0 text-muted-foreground group-open:rotate-180"
            />
          </summary>
          {/* Rows of a firm with many workers are drawn only once somebody asks for them. */}
          {signedOpen && <div className="mt-2">{rows(signed)}</div>}
        </details>
      )}
    </>
  );
}

function AgreementRow({
  item,
  participation,
  signVariant,
}: {
  item: AgreementItem;
  participation: Participation;
  signVariant: 'default' | 'secondary';
}) {
  const { t } = useLingui();
  const formatDate = useFormatDate();
  const dayOf = (iso: string | null) => (iso ? formatDate(romanianDayOf(iso)) : '');
  const { agreement } = item;
  const employeeSignedAt = agreement.renewal?.employeeSignedAt ?? agreement.employeeSignedAt;
  const day = dayOf(agreement.employerSignedAt ?? agreement.signedAt);
  return (
    <li
      data-testid="agreement-row"
      data-awaiting={item.awaitingEmployer}
      className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-3"
    >
      <span className="grid min-w-40 flex-1 gap-0.5 wrap-anywhere">
        <span className="font-medium">{employeeNameOf(item.employee)}</span>
        <span className="text-sm text-muted-foreground">
          {item.awaitingEmployer
            ? t`A semnat pe ${dayOf(employeeSignedAt)}`
            : t`Semnat electronic pe ${day}`}
        </span>
      </span>
      <span className="flex flex-wrap gap-2">
        <AgreementPdfButton
          participantId={participation.participantId}
          employeeId={item.employee.id}
        />
        {item.awaitingEmployer && (
          <Button asChild variant={signVariant} className="h-11 px-4">
            <Link
              to="/semneaza"
              search={{ acord: item.employee.id }}
              data-replay-copy
              data-testid="agreement-sign"
            >
              <Trans>Semnează</Trans>
            </Link>
          </Button>
        )}
      </span>
    </li>
  );
}

// Each worker's documents one after another, in the order the oldest of them was requested.
function documentsOf(waiting: WaitingSignature[]) {
  const workers = new Map<string, Map<string, WaitingSignature[]>>();
  for (const signature of waiting) {
    const documents = workers.get(signature.employee.id) ?? new Map<string, WaitingSignature[]>();
    const key = documentKeyOf(signature);
    documents.set(key, [...(documents.get(key) ?? []), signature]);
    workers.set(signature.employee.id, documents);
  }
  return [...workers.values()].flatMap((documents) => [...documents]);
}

function PendingDocuments({ participantId }: { participantId: string }) {
  const { t } = useLingui();
  const { waiting, isPending, refetch } = useFirmSignatures(participantId);
  return (
    <Section title={t`Semnături în așteptare`} testId="client-pending-requests">
      {isPending ? (
        <PageLoading />
      ) : !waiting ? (
        <PageFailed onRetry={refetch} />
      ) : waiting.length === 0 ? (
        <p data-replay-copy data-testid="client-pending-none" className={emptyClass}>
          <Trans>Tot ce a fost trimis spre semnare este semnat.</Trans>
        </p>
      ) : (
        <Rows>
          {documentsOf(waiting).map(([key, signatures]) => (
            <PendingRow key={key} signatures={signatures} />
          ))}
        </Rows>
      )}
    </Section>
  );
}

function pageOf([first]: WaitingSignature[], mine: boolean) {
  const { employee, record, testSheet } = first!;
  if (mine) {
    return linkOptions({
      to: '/semneaza',
      search: record ? { instruire: record.id } : { test: testSheet?.resultId },
    });
  }
  const params = { employeeId: employee.id };
  return record
    ? linkOptions({
        to: '/angajati/$employeeId/instruiri/$recordId',
        params: { ...params, recordId: record.id },
      })
    : linkOptions({ to: '/angajati/$employeeId', params });
}

function PendingRow({ signatures }: { signatures: WaitingSignature[] }) {
  const { t } = useLingui();
  const formatDate = useFormatDate();
  const documentOf = useRequestDocument();
  const signerNames = useSignerNames();
  const document = documentOf(signatures[0]!);
  const day = formatDate(document.day);
  const people = signerNames(signatures);
  const mine = signatures.some((signature) => signature.mine);
  return (
    <li>
      <Link
        {...pageOf(signatures, mine)}
        data-testid="client-pending-document"
        data-kind={signatures[0]!.kind}
        className={rowClass}
      >
        <RowContent
          title={employeeNameOf(signatures[0]!.employee)}
          description={
            <>
              {`${document.title}, ${day}`}
              <span className="block">{t`Așteaptă semnătura: ${people}`}</span>
            </>
          }
          {...(mine && { state: { text: t`De semnat`, tone: 'warning' as const } })}
        />
      </Link>
    </li>
  );
}
