import { useLingui } from '@lingui/react/macro';
import { trainingDomains } from '@ssm-usor/contracts';
import { Navigate } from '@tanstack/react-router';

import {
  useListPortalClientEmployees,
  useListPortalEmployeeTrainingRecords,
} from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import { BackHeader, Page, PageFailed, PageLoading } from '@/components/page';
import { Section } from '@/components/rows';
import { TrainingSheetRows } from '@/features/documents/training-sheet-rows';
import { isAdministrator, useParticipation } from '@/features/participation/participation-context';
import { employeeNameOf } from '@/features/signing/signing-items';
import { useFirmSignatures } from '@/features/signing/waiting-signatures';
import { useEmployeeSheetAccess } from '@/features/training/sheet-access';
import { useApiRequest } from '@/lib/request';

import { EmployeeNotFound } from './employee-not-found';
import { EmployeeStanding } from './employee-standing';
import { EmployeeTrainings } from './employee-trainings';

export function EmployeePage({ employeeId }: { employeeId: string }) {
  const participation = useParticipation();
  if (!isAdministrator(participation)) return <Navigate to="/" replace />;
  return (
    <Page testId="employee-page">
      <EmployeeDetail participantId={participation.participantId} employeeId={employeeId} />
    </Page>
  );
}

function EmployeeDetail({
  participantId,
  employeeId,
}: {
  participantId: string;
  employeeId: string;
}) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const employees = useListPortalClientEmployees(participantId, { request: apiRequest });
  const records = useListPortalEmployeeTrainingRecords(participantId, employeeId, {
    request: apiRequest,
  });
  const sheets = useEmployeeSheetAccess(participantId, employeeId);
  const signatures = useFirmSignatures(participantId);

  if (records.error instanceof ApiHttpError && records.error.status === 404) {
    return <EmployeeNotFound />;
  }
  if ([employees, records, sheets, signatures].some(({ isPending }) => isPending)) {
    return <PageLoading />;
  }

  const employee = employees.isError
    ? undefined
    : employees.data?.items.find(({ id }) => id === employeeId);
  // Someone who left is no longer in the list, but a signature may still lead to their records.
  const named =
    employee ?? signatures.waiting?.find((each) => each.employee.id === employeeId)?.employee;
  const name = named && employeeNameOf(named);
  const trainings = records.isError ? null : (records.data?.items ?? []);

  return (
    <>
      <BackHeader
        to="/angajati"
        backLabel={t`Înapoi la Lucrători`}
        title={name ?? t`Lucrător`}
        description={employee && [employee.position, employee.workplace].filter(Boolean).join(', ')}
      />
      {/* The last row takes the height the taller right column leaves over. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:grid-rows-[auto_1fr] lg:gap-y-7 lg:*:col-start-1">
        {(employees.isError || employee) && (
          <Section title={t`Instruirea`} testId="employee-standing">
            {employee ? (
              <EmployeeStanding employee={employee} />
            ) : (
              <PageFailed onRetry={() => void employees.refetch()} />
            )}
          </Section>
        )}
        <Section
          title={t`Fișele individuale`}
          testId="employee-sheets"
          className="lg:col-start-2! lg:row-span-2 lg:row-start-1"
        >
          {sheets.access.sheets && !sheets.isError ? (
            <TrainingSheetRows
              sheets={trainingDomains.map((domain) => ({
                domain,
                trainings:
                  trainings && trainings.filter((record) => record.domain === domain).length,
              }))}
              access={{ ...sheets.access, sheets: sheets.access.sheets }}
            />
          ) : (
            <PageFailed onRetry={sheets.refetch} />
          )}
        </Section>
        <Section title={t`Instruiri`} testId="employee-trainings">
          {trainings ? (
            <EmployeeTrainings
              employeeId={employeeId}
              employeeName={name}
              records={trainings}
              signatures={signatures}
            />
          ) : (
            <PageFailed onRetry={() => void records.refetch()} />
          )}
        </Section>
      </div>
    </>
  );
}
