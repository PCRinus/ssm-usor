import { Trans, useLingui } from '@lingui/react/macro';
import type { SignatureRequestSlot } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { useIsDesktop } from '@ssm-usor/ui/hooks/use-mobile';
import { Link } from '@tanstack/react-router';
import { PenLine } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

import { FactRows } from '@/components/facts';
import { BackHeader, cardClass } from '@/components/page';
import { Section } from '@/components/rows';
import { useFormatDate, useFormatDuration } from '@/lib/format';
import { supplementaryReasonMessage } from '@/lib/labels';

import { RecordSignatures } from './record-signatures';
import { type TrainingRecord, useTrainingTitle } from './training-items';

type Back = Pick<ComponentProps<typeof BackHeader>, 'to' | 'params' | 'backLabel'>;

export function RecordNotFound({ back }: { back: Back }) {
  const { t } = useLingui();
  return (
    <BackHeader
      {...back}
      replayCopy
      title={t`Instruirea nu a fost găsită`}
      description={t`Poate a fost scoasă din evidența firmei.`}
    />
  );
}

export function RecordDetail({
  record,
  back,
  description,
  trainee,
  mine,
  children,
}: {
  record: TrainingRecord;
  back: Back;
  description: string;
  trainee: string;
  // The slots that wait for whoever is looking.
  mine: ReadonlySet<SignatureRequestSlot>;
  children?: ReactNode;
}) {
  const { t } = useLingui();
  const trainingTitle = useTrainingTitle();
  const desktop = useIsDesktop();
  const sign = mine.size > 0 && (
    <Button asChild className="h-12 px-6 text-base">
      <Link
        to="/semneaza"
        search={{ instruire: record.id }}
        data-replay-copy
        data-testid="training-record-sign"
      >
        <PenLine aria-hidden="true" />
        <Trans>Semnează instruirea</Trans>
      </Link>
    </Button>
  );
  return (
    <>
      <BackHeader
        {...back}
        title={trainingTitle(record)}
        description={description}
        action={desktop && sign}
      />
      {children}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
        <div className="grid content-start gap-6">
          <Section title={t`Ce s-a predat`} testId="training-record-material">
            <p
              className={`${cardClass} p-4 leading-relaxed wrap-anywhere whitespace-pre-line ${record.material === null ? 'text-muted-foreground' : ''}`}
            >
              {record.material ?? t`Material necompletat pe fișă`}
            </p>
          </Section>
          <RecordFacts record={record} />
        </div>
        <RecordSignatures record={record} trainee={trainee} mine={mine} />
      </div>
      {!desktop && sign}
    </>
  );
}

function RecordFacts({ record }: { record: TrainingRecord }) {
  const { t, i18n } = useLingui();
  const formatDate = useFormatDate();
  const formatDuration = useFormatDuration();
  const { trainer, verifier, admission, supplementaryReason } = record;
  const person = (name: string, jobTitle: string | null) =>
    [name, jobTitle].filter(Boolean).join(', ');

  return (
    <FactRows
      testId="training-record-facts"
      facts={[
        {
          label: t`Instructor`,
          value: person(trainer.name ?? t`nume neînscris pe fișă`, trainer.jobTitle),
        },
        ...(verifier
          ? [{ label: t`Verificator`, value: person(verifier.name, verifier.jobTitle) }]
          : []),
        {
          label: t`Durata`,
          value:
            record.durationMinutes === null
              ? t`Necompletată pe fișă`
              : formatDuration(record.durationMinutes),
        },
        ...(supplementaryReason
          ? [
              {
                label: t`Motivul`,
                value: i18n._(supplementaryReasonMessage(record.domain, supplementaryReason)),
              },
            ]
          : []),
        { label: t`Ocupația`, value: record.occupation },
        ...(admission
          ? [
              {
                label: t`Admis la lucru`,
                value: `${formatDate(admission.admittedOn)}, ${person(admission.name, admission.jobTitle)}`,
              },
            ]
          : []),
      ]}
    />
  );
}
