import { useLingui } from '@lingui/react/macro';
import { Navigate } from '@tanstack/react-router';

import { useListPortalTrainingRecords } from '@/api/generated/api';
import { Page, PageFailed, PageLoading } from '@/components/page';
import { useParticipation } from '@/features/participation/participation-context';
import { useFormatDate } from '@/lib/format';
import { useApiRequest } from '@/lib/request';

import { RecordDetail, RecordNotFound } from './record-detail';
import { traineeStateOf } from './training-items';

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
  const records = useListPortalTrainingRecords(participantId, { request: apiRequest });

  if (records.isPending) return <PageLoading />;
  if (records.isError) return <PageFailed onRetry={() => void records.refetch()} />;
  const record = records.data.items.find(({ id }) => id === recordId);
  const back = { to: '/instruiri', backLabel: t`Înapoi la Instruiri` } as const;
  if (!record) return <RecordNotFound back={back} />;
  return (
    <RecordDetail
      record={record}
      back={back}
      description={formatDate(record.heldOn)}
      trainee={t`Tu`}
      mine={new Set(traineeStateOf(record) === 'pending' ? ['trainee' as const] : [])}
    />
  );
}
