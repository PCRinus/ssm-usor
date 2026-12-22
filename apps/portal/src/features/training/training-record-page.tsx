import { Trans, useLingui } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import { useIsDesktop } from '@ssm-usor/ui/hooks/use-mobile';
import { Link, Navigate } from '@tanstack/react-router';
import { PenLine } from 'lucide-react';

import { useListPortalTrainingRecords } from '@/api/generated/api';
import { FactRows } from '@/components/facts';
import { BackHeader, cardClass, Page, PageFailed, PageLoading } from '@/components/page';
import { Section } from '@/components/rows';
import { useParticipation } from '@/features/participation/participation-context';
import { useFormatDate, useFormatDuration } from '@/lib/format';
import { supplementaryReasonMessages } from '@/lib/labels';
import { useApiRequest } from '@/lib/request';

import { RecordSignatures } from './record-signatures';
import { traineeStateOf, type TrainingRecord, useTrainingTitle } from './training-items';

export function TrainingRecordPage({ recordId }: { recordId: string }) {
  const participation = useParticipation();
  if (participation.employeeId === null) return <Navigate to="/" replace />;
  return (
    <Page testId="training-record-page">
      <OwnRecord participantId={participation.participantId} recordId={recordId} />
    </Page>
  );
}

function OwnRecord({ participantId, recordId }: { participantId: string; recordId: string }) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const formatDate = useFormatDate();
  const trainingTitle = useTrainingTitle();
  const desktop = useIsDesktop();
  const records = useListPortalTrainingRecords(participantId, { request: apiRequest });

  if (records.isPending) return <PageLoading />;
  if (records.isError) return <PageFailed onRetry={() => void records.refetch()} />;
  const record = records.data.items.find(({ id }) => id === recordId);
  const back = { to: '/instruiri', backLabel: t`Înapoi la Instruiri` } as const;
  if (!record) {
    return (
      <BackHeader
        {...back}
        replayCopy
        title={t`Instruirea nu a fost găsită`}
        description={t`Poate a fost scoasă din evidența firmei.`}
      />
    );
  }

  const sign = traineeStateOf(record) === 'pending' && (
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
        description={formatDate(record.heldOn)}
        action={desktop && sign}
      />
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
        <RecordSignatures record={record} trainee={t`Tu`} />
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
          ? [{ label: t`Motivul`, value: i18n._(supplementaryReasonMessages[supplementaryReason]) }]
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
