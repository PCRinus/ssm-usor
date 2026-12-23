import { useLingui } from '@lingui/react/macro';
import { trainingDomains } from '@ssm-usor/contracts';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Navigate } from '@tanstack/react-router';

import {
  useGetPortalSigningAgreementState,
  useGetPortalTests,
  useListPortalAccidentDocuments,
  useListPortalTrainingRecords,
} from '@/api/generated/api';
import { Page, PageFailed, PageHeader, PageLoading } from '@/components/page';
import { Rows, Section } from '@/components/rows';
import {
  type Participation,
  useParticipation,
} from '@/features/participation/participation-context';
import { useOwnSheetAccess } from '@/features/training/sheet-access';
import { useApiRequest } from '@/lib/request';

import { AccidentSection } from './accident-rows';
import { AgreementRow } from './agreement-row';
import { ArchiveDownload } from './archive-download';
import { TestSheetRows } from './test-sheet-rows';
import { TrainingSheetRows } from './training-sheet-rows';

export function DocumentsPage() {
  const participation = useParticipation();
  if (participation.employeeId === null) return <Navigate to="/" replace />;
  return (
    <Page testId="documents-page">
      <OwnDocuments participation={participation} />
    </Page>
  );
}

function OwnDocuments({ participation }: { participation: Participation }) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const { participantId, fullName } = participation;
  const sheets = useOwnSheetAccess(participantId);
  const records = useListPortalTrainingRecords(participantId, { request: apiRequest });
  const tests = useGetPortalTests(participantId, { request: apiRequest });
  const agreement = useGetPortalSigningAgreementState(participantId, { request: apiRequest });
  const accidents = useListPortalAccidentDocuments(participantId, { request: apiRequest });

  const trained = trainingDomains
    .map((domain) => ({
      domain,
      trainings: records.data
        ? records.data.items.filter((record) => record.domain === domain).length
        : null,
    }))
    .filter(({ trainings }) => trainings !== 0);
  const results = tests.data
    ? [...tests.data.ssm.results, ...tests.data.su.results]
        .filter(({ source }) => source === 'portal')
        .sort((a, b) => b.takenOn.localeCompare(a.takenOn))
    : [];

  const training = (trained.length > 0 || tests.isError || results.length > 0) && (
    <div className="grid content-start gap-6 lg:gap-7">
      {trained.length > 0 && (
        <Section title={t`Fișele tale`} testId="documents-sheets">
          {sheets.isPending ? (
            <PageLoading />
          ) : sheets.access.sheets ? (
            <TrainingSheetRows
              sheets={trained}
              access={{ ...sheets.access, sheets: sheets.access.sheets }}
            />
          ) : (
            <PageFailed onRetry={sheets.refetch} />
          )}
        </Section>
      )}
      {(tests.isError || results.length > 0) && (
        <Section title={t`Fișe de test`} testId="documents-tests">
          {tests.isError ? (
            <PageFailed onRetry={() => void tests.refetch()} />
          ) : (
            <TestSheetRows participantId={participantId} results={results} />
          )}
        </Section>
      )}
    </div>
  );

  return (
    <div className="grid gap-6 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_auto]">
      <PageHeader replayCopy title={t`Documente`} />
      {/* Only these two decide whether the page has one column or two. */}
      {records.isPending || tests.isPending ? (
        <PageLoading />
      ) : (
        <div className={cn('grid gap-6 lg:col-span-2', training && 'lg:grid-cols-2')}>
          {training}
          <div className="grid content-start gap-6 lg:gap-7">
            <Section title={t`Acorduri`} testId="documents-agreements">
              {agreement.isPending ? (
                <PageLoading />
              ) : agreement.data ? (
                <Rows>
                  <AgreementRow participantId={participantId} state={agreement.data} />
                </Rows>
              ) : (
                <PageFailed onRetry={() => void agreement.refetch()} />
              )}
            </Section>
            {accidents.data?.items.map((accident) => (
              <AccidentSection
                key={accident.caseId}
                participantId={participantId}
                accident={accident}
              />
            ))}
            {accidents.isError && (
              <Section title={t`Accidente de muncă`} testId="documents-accidents">
                <PageFailed onRetry={() => void accidents.refetch()} />
              </Section>
            )}
          </div>
        </div>
      )}
      {/* Kept while a list is asked for again: leaving the page is what stops a download. */}
      <ArchiveDownload
        participantId={participantId}
        employeeName={fullName}
        className="content-start lg:col-start-2 lg:row-start-1 lg:max-w-80 lg:justify-self-end"
      />
    </div>
  );
}
