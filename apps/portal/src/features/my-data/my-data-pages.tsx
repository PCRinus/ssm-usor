import { Trans, useLingui } from '@lingui/react/macro';
import { Navigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { type PortalEmployeeDataResponse, useGetPortalEmployeeData } from '@/api/generated/api';
import { AskProvider } from '@/components/ask-provider';
import { FactRows } from '@/components/facts';
import { BackHeader, Page, PageFailed, PageGrid, PageLoading } from '@/components/page';
import { useParticipation } from '@/features/participation/participation-context';
import { useApiRequest } from '@/lib/request';

import { EmployeeArchiveCard } from './employee-archive-card';
import { type EmployeeFact, useEmployeeFacts } from './employee-facts';

type Employee = PortalEmployeeDataResponse['employee'];

export function WorkDataPage() {
  const { t } = useLingui();
  const { work } = useEmployeeFacts();
  return (
    <DataPage
      title={t`La locul de muncă`}
      facts={work}
      note={({ workplace }) =>
        // A sheet takes the firm's only workplace, and cannot be drawn up when there are several.
        workplace === null ? (
          <Trans>
            Un câmp necompletat apare gol și pe fișă, în afară de punctul de lucru, pe care fișa îl
            poate cere.
          </Trans>
        ) : (
          <EmptyOnSheet />
        )
      }
    />
  );
}

export function PersonalDataPage() {
  const { t } = useLingui();
  const { personal } = useEmployeeFacts();
  const { participantId } = useParticipation();
  return (
    <DataPage
      title={t`Date personale`}
      description={t`Așa apar pe fișele tale`}
      facts={personal}
      note={({ residenceAddress }) => (
        <>
          <EmptyOnSheet />
          {residenceAddress && (
            <>
              {' '}
              <Trans>Adresa unde locuiești nu apare pe fișă.</Trans>
            </>
          )}
        </>
      )}
      after={({ lastName, firstName }) => (
        <EmployeeArchiveCard
          participantId={participantId}
          employeeName={`${lastName} ${firstName}`}
        />
      )}
    />
  );
}

export function CommuteDataPage() {
  const { t } = useLingui();
  const { commute } = useEmployeeFacts();
  return (
    <DataPage
      title={t`Traseul de deplasare`}
      intro={t`Drumul tău obișnuit între casă și muncă. Un accident pe acest traseu, în durata lui normală, poate fi accident de muncă.`}
      facts={commute}
      note={() => (
        <Trans>
          Un câmp necompletat apare gol și pe fișă, în afară de rută, pe care fișa SSM o cere.
        </Trans>
      )}
    />
  );
}

function EmptyOnSheet() {
  return <Trans>Un câmp necompletat apare gol și pe fișă.</Trans>;
}

function DataPage({
  title,
  description,
  intro,
  facts,
  note,
  after,
}: {
  title: string;
  description?: string;
  intro?: string;
  facts: (employee: Employee) => EmployeeFact[];
  note: (employee: Employee) => ReactNode;
  after?: (employee: Employee) => ReactNode;
}) {
  const { t } = useLingui();
  const { employeeId, participantId } = useParticipation();
  const data = useGetPortalEmployeeData(participantId, {
    request: useApiRequest(),
    query: { enabled: employeeId !== null },
  });
  if (employeeId === null) return <Navigate to="/contul-meu" replace />;

  return (
    <Page testId="my-data-page">
      <BackHeader
        to="/contul-meu"
        backLabel={t`Înapoi la Contul meu`}
        replayCopy
        title={title}
        {...(description && { description })}
      />
      {data.isPending ? (
        <PageLoading />
      ) : data.isError ? (
        <PageFailed onRetry={() => void data.refetch()} />
      ) : (
        <PageGrid>
          <div className="grid gap-4 lg:col-span-7">
            {intro && (
              <p data-replay-copy className="leading-relaxed">
                {intro}
              </p>
            )}
            <FactRows testId="my-data" facts={facts(data.data.employee)} />
            <p
              data-replay-copy
              data-testid="my-data-note"
              className="text-[0.9375rem] leading-relaxed text-muted-foreground"
            >
              {note(data.data.employee)}
            </p>
          </div>
          <div className="grid gap-6 lg:col-span-5">
            <AskProvider provider={data.data.provider} />
            {after?.(data.data.employee)}
          </div>
        </PageGrid>
      )}
    </Page>
  );
}
