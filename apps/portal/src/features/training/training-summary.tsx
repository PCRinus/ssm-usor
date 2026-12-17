import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { type TrainingDomain, trainingDomains } from '@ssm-usor/contracts';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Link } from '@tanstack/react-router';
import { Signature } from 'lucide-react';

import type { PortalTrainingRecordsResponse } from '@/api/generated/api';
import { cardClass } from '@/components/page';
import { useFormatDate } from '@/lib/format';
import { trainingDomainMessages } from '@/lib/labels';

import { signedSheet } from './signed-sheet';
import { TrainingStateBadge } from './training-state-badge';
import {
  type SheetAccess,
  storedSequenceOf,
  useSheetActions,
  useStoredSheetLink,
} from './use-sheet-actions';

export function TrainingSummary({
  records,
  sheetAccess,
}: {
  records: PortalTrainingRecordsResponse;
  sheetAccess: SheetAccess;
}) {
  return (
    <section aria-labelledby="training-summary-title" className="grid gap-3 sm:gap-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2
          data-replay-copy
          id="training-summary-title"
          className="text-lg font-semibold tracking-tight sm:text-[1.1875rem]"
        >
          <Trans>Instruirea ta</Trans>
        </h2>
        <Link
          data-replay-copy
          to="/instruiri"
          data-testid="training-summary-link"
          className="text-sm font-medium underline-offset-4 hover:underline"
        >
          <Trans>Vezi instruirile</Trans>
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
        {trainingDomains.map((domain) => (
          <DomainCard key={domain} domain={domain} records={records} sheetAccess={sheetAccess} />
        ))}
      </div>
    </section>
  );
}

function DomainCard({
  domain,
  records,
  sheetAccess,
}: {
  domain: TrainingDomain;
  records: PortalTrainingRecordsResponse;
  sheetAccess: SheetAccess;
}) {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const label = i18n._(trainingDomainMessages[domain]);
  const status = records.training[domain];
  const last = records.items.find((record) => record.domain === domain);
  const fromPaper = records.items.filter(
    (record) => record.domain === domain && record.source === 'paper'
  ).length;
  const sheetReady = sheetAccess.sheets?.[domain].ready === true;

  return (
    <article
      data-testid={`training-summary-${domain}`}
      className={`${cardClass} grid content-start gap-3 px-4 py-4 sm:gap-3.5 sm:px-5`}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[0.9375rem] font-semibold sm:text-base">{t`Instruire ${label}`}</h3>
        {status.state && (
          <TrainingStateBadge state={status.state} testId={`training-state-${domain}`} />
        )}
      </div>
      {last ? (
        <>
          <dl className="grid grid-cols-2 gap-3">
            <div className="grid content-start gap-0.5">
              <dt data-replay-copy className="text-xs text-muted-foreground sm:text-[0.8125rem]">
                <Trans>Următoarea</Trans>
              </dt>
              <dd
                data-testid={`training-due-${domain}`}
                className="text-sm font-medium tabular-nums sm:text-[0.9375rem]"
              >
                {status.dueOn ? formatDate(status.dueOn, 'short') : t`Nestabilită`}
              </dd>
            </div>
            <div className="grid content-start gap-0.5">
              <dt data-replay-copy className="text-xs text-muted-foreground sm:text-[0.8125rem]">
                <Trans>Ultima</Trans>
              </dt>
              <dd
                data-testid={`training-last-${domain}`}
                className="text-sm font-medium tabular-nums sm:text-[0.9375rem]"
              >
                {formatDate(last.heldOn, 'short')}
              </dd>
            </div>
          </dl>
          {fromPaper > 0 && (
            <p
              data-testid={`training-summary-paper-${domain}`}
              className="flex items-start gap-2 text-[0.8125rem] leading-snug text-muted-foreground"
            >
              <Signature aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {t({
                message: plural(fromPaper, {
                  one: 'O instruire de pe fișa pe hârtie, semnată acolo.',
                  few: '# instruiri de pe fișa pe hârtie, semnate acolo.',
                  other: '# de instruiri de pe fișa pe hârtie, semnate acolo.',
                }),
              })}
            </p>
          )}
          {sheetReady && <SheetLink domain={domain} label={label} sheetAccess={sheetAccess} />}
        </>
      ) : (
        <p data-testid={`training-untrained-${domain}`} className="text-sm leading-relaxed">
          {t`Prima instruire ${label} nu a fost încă înregistrată.`}
        </p>
      )}
    </article>
  );
}

function SheetLink({
  domain,
  label,
  sheetAccess,
}: {
  domain: TrainingDomain;
  label: string;
  sheetAccess: SheetAccess;
}) {
  const { t } = useLingui();
  const { busy, failure, open } = useSheetActions(
    domain,
    sheetAccess.loadSheet,
    sheetAccess.onStale
  );
  const sheet = sheetAccess.sheets?.[domain];
  const link = useStoredSheetLink(domain, storedSequenceOf(sheet), sheet, sheetAccess, 'inline');
  const text = signedSheet(sheet)
    ? t`Fișa individuală ${label}, semnată electronic, PDF`
    : t`Fișa individuală ${label}, PDF`;
  const className =
    'w-fit rounded-sm text-left text-sm font-medium underline underline-offset-4 hover:text-foreground/80 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60';
  if (link.href) {
    return (
      <a
        data-testid={`training-summary-sheet-${domain}`}
        href={link.href}
        target={link.target}
        onClick={(event) => void link.onClick(event)}
        className={className}
      >
        {text}
      </a>
    );
  }
  const stored = storedSequenceOf(sheet) !== null;
  return (
    <>
      <button
        type="button"
        data-testid={`training-summary-sheet-${domain}`}
        disabled={stored ? !link.error : busy !== null}
        onClick={() => void (stored ? link.refetch() : open())}
        className={className}
      >
        {busy || (stored && !link.error) ? t`Se pregătește fișa…` : text}
      </button>
      {failure && <Notice variant="destructive">{failure}</Notice>}
    </>
  );
}
