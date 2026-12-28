import type { DocumentSet } from '@ssm-usor/contracts';

import { MissingDataList } from '@/features/missing-data/missing-data-list';
import { useStartWayBack } from '@/features/missing-data/way-back';

import { MissingRowAction } from './missing-row-action';
import type { WaitingDocumentGroups } from './readiness-sections';

export function WaitingDocument({
  document,
  clientId,
  userId,
  set,
  onClose,
  onlyWaiting = true,
}: {
  document: WaitingDocumentGroups;
  clientId: string;
  userId: string;
  set: DocumentSet;
  onClose?: () => void;
  onlyWaiting?: boolean;
}) {
  const startWayBack = useStartWayBack();
  const testId = onClose ? 'generate-waiting' : 'folder-waiting';
  return (
    <div data-testid={testId} className="grid gap-3">
      <p className="text-sm">
        <strong className="font-semibold">{document.title}</strong>{' '}
        <span className="text-muted-foreground">
          se generează după ce completezi ce lipsește mai jos.
          {onlyWaiting ? '' : ' Celelalte documente nu o așteaptă.'}
        </span>
      </p>
      <MissingDataList
        groups={document.groups}
        testId={testId}
        onFollow={(row) => {
          startWayBack({
            userId,
            clientId,
            to: set === 'occupational_safety' ? 'documents' : 'fire-safety-documents',
            currentKey: row.key,
          });
          onClose?.();
        }}
        renderAction={(action) => <MissingRowAction clientId={clientId} action={action} />}
      />
    </div>
  );
}
