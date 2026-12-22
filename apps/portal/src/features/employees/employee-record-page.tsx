import { useLingui } from '@lingui/react/macro';
import { Navigate } from '@tanstack/react-router';

import {
  useListPortalClientEmployees,
  useListPortalEmployeeTrainingRecords,
} from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import { Page, PageFailed, PageLoading } from '@/components/page';
import {
  isAdministrator,
  type Participation,
  useParticipation,
} from '@/features/participation/participation-context';
import { SignaturesUnread } from '@/features/signing/signatures-unread';
import { employeeNameOf } from '@/features/signing/signing-items';
import { useFirmSignatures } from '@/features/signing/waiting-signatures';
import { RecordDetail, RecordNotFound } from '@/features/training/record-detail';
import { useFormatDate } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

import { EmployeeNotFound } from './employee-not-found';

export function EmployeeRecordPage(props: { employeeId: string; recordId: string }) {
  const participation = useParticipation();
  if (!isAdministrator(participation)) return <Navigate to="/" replace />;
  return (
    <Page testId="employee-record-page">
      <EmployeeRecord participation={participation} {...props} />
    </Page>
  );
}

function EmployeeRecord({
  participation,
  employeeId,
  recordId,
}: {
  participation: Participation;
  employeeId: string;
  recordId: string;
}) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const formatDate = useFormatDate();
  const { participantId } = participation;
  const employees = useListPortalClientEmployees(participantId, { request: apiRequest });
  const records = useListPortalEmployeeTrainingRecords(participantId, employeeId, {
    request: apiRequest,
  });
  const signatures = useFirmSignatures(participantId);

  if (records.error instanceof ApiHttpError && records.error.status === 404) {
    return <EmployeeNotFound />;
  }
  if (employees.isPending || records.isPending || signatures.isPending) return <PageLoading />;
  if (employees.isError || records.isError) {
    return (
      <PageFailed
        onRetry={() => {
          if (employees.isError) void employees.refetch();
          if (records.isError) void records.refetch();
        }}
      />
    );
  }

  const record = records.data.items.find(({ id }) => id === recordId);
  const back = {
    to: '/angajati/$employeeId',
    params: { employeeId },
    backLabel: t`Înapoi la lucrător`,
  } as const;
  if (!record) return <RecordNotFound back={back} />;

  // Someone who left is no longer in the list.
  const employee =
    employees.data.items.find(({ id }) => id === employeeId) ??
    signatures.waiting?.find((each) => each.employee.id === employeeId)?.employee;
  const name =
    (employee && employeeNameOf(employee)) ??
    record.slots.find(({ slot }) => slot === 'trainee')?.signerName ??
    t`Lucrător`;
  const mine = (signatures.waiting ?? []).filter(
    (signature) => signature.mine && signature.record?.id === recordId
  );
  const day = formatDate(record.heldOn);
  return (
    <RecordDetail
      record={record}
      back={back}
      description={`${name}, ${day}`}
      trainee={employeeId === participation.employeeId ? t`Tu` : name}
      mine={new Set(mine.map(({ slot }) => slot))}
    >
      {signatures.isError && record.slots.some(({ state }) => state === 'pending') && (
        <SignaturesUnread onRetry={signatures.refetch} />
      )}
    </RecordDetail>
  );
}
