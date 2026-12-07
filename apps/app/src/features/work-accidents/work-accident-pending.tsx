import { Skeleton } from '@ssm-usor/ui/components/skeleton';

import { RecordHeaderPending } from '@/features/clients/record-header';

import { WorkAccidentBack } from './work-accident-back';

export function WorkAccidentPending() {
  return (
    <div className="grid gap-5" aria-busy="true">
      <RecordHeaderPending back={<WorkAccidentBack />} />
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}
