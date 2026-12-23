import { createFileRoute } from '@tanstack/react-router';

import { TrainingRecordPage } from '@/features/training/training-record-page';

export const Route = createFileRoute('/_participant/_portal/instruiri/$recordId')({
  component: TrainingRecordRoute,
});

function TrainingRecordRoute() {
  const { recordId } = Route.useParams();
  return <TrainingRecordPage recordId={recordId} />;
}
