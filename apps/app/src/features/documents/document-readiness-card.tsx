import type { DocumentSet } from '@ssm-usor/contracts';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useId } from 'react';

import { LoadFailed } from '@/components/load-failed';
import { whiteBlock } from '@/components/page-spacing';
import { MissingDataList } from '@/features/missing-data/missing-data-list';
import {
  countRows,
  missingCountLabel,
  type MissingGroup,
  type MissingRow,
} from '@/features/missing-data/missing-rows';
import { useStartWayBack } from '@/features/missing-data/way-back';

import { MissingRowAction } from './missing-row-action';
import type { WaitingDocumentGroups } from './readiness-sections';

export const missingDataSectionId = 'ce-lipseste';

export function DocumentReadinessCard({
  set,
  clientId,
  userId,
  blocking,
  waiting,
  onlyWaiting,
  isError = false,
  isFetching = false,
  error,
  onRetry,
}: {
  set: DocumentSet;
  clientId: string;
  userId: string;
  blocking: readonly MissingGroup[];
  waiting: readonly WaitingDocumentGroups[];
  onlyWaiting: boolean;
  isError?: boolean;
  isFetching?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  const headingId = useId();
  const startWayBack = useStartWayBack();
  const blockingCount = countRows(blocking);
  const hasBlocking = blockingCount > 0;
  const hasWaiting = waiting.length > 0;

  if (!hasBlocking && !hasWaiting && !isError) return null;

  if (isError && !hasBlocking && !hasWaiting) {
    return (
      <section
        id={missingDataSectionId}
        tabIndex={-1}
        aria-labelledby={headingId}
        data-testid="documents-readiness"
        className="grid min-w-0 scroll-mt-24 gap-3 outline-none"
      >
        <h2 id={headingId} className="text-lg leading-snug font-semibold">
          Ce lipsește înainte de generare
        </h2>
        <div className={cn(whiteBlock, 'p-4 sm:p-6')}>
          <LoadFailed error={error} busy={isFetching} onRetry={onRetry ?? (() => {})}>
            Nu am putut verifica datele clientului.
          </LoadFailed>
        </div>
      </section>
    );
  }

  const destination = set === 'occupational_safety' ? 'documents' : 'fire-safety-documents';
  const onFollow = (row: MissingRow) =>
    startWayBack({ userId, clientId, to: destination, currentKey: row.key });
  const renderAction = (action: NonNullable<MissingRow['action']>) => (
    <MissingRowAction clientId={clientId} action={action} />
  );

  return (
    <section
      id={missingDataSectionId}
      tabIndex={-1}
      aria-labelledby={headingId}
      data-testid="documents-readiness"
      className="grid min-w-0 scroll-mt-24 gap-3 outline-none"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className="text-lg leading-snug font-semibold">
          {hasBlocking ? 'Ce lipsește înainte de generare' : 'Documente care așteaptă date'}
        </h2>
        {hasBlocking && (
          <span
            data-testid="readiness-missing-count"
            className="text-sm font-medium text-warning-foreground"
          >
            {missingCountLabel(blockingCount)}
          </span>
        )}
      </div>
      <div className={cn(whiteBlock, 'grid gap-6 p-4 sm:p-6')}>
        {hasBlocking && (
          <div data-testid="readiness-missing" className="grid gap-4">
            <p className="max-w-[68ch] text-sm text-muted-foreground">
              Completează datele de mai jos pentru a genera documentația fără câmpuri goale.
            </p>
            <MissingDataList
              variant="flat"
              collapseOver={4}
              groups={blocking}
              testId="readiness-missing"
              onFollow={onFollow}
              renderAction={renderAction}
            />
          </div>
        )}
        {hasWaiting && (
          <div
            data-testid="readiness-waiting-section"
            className={cn('grid gap-5', hasBlocking && 'border-t border-row-rule pt-5')}
          >
            {hasBlocking && (
              <div className="grid gap-1">
                <h3 className="text-sm font-semibold">Documente care așteaptă date</h3>
                <p className="max-w-[68ch] text-sm text-muted-foreground">
                  Restul documentației se poate genera fără ele; acestea se adaugă după ce
                  completezi ce lipsește.
                </p>
              </div>
            )}
            {waiting.map((each, index) => (
              <div
                key={each.typeKey}
                data-testid="readiness-waiting"
                data-type-key={each.typeKey}
                className={cn('grid gap-3', index > 0 && 'border-t border-row-rule pt-4')}
              >
                <p className="max-w-[68ch] text-sm">
                  <strong className="font-semibold">{each.title}</strong>{' '}
                  <span className="text-muted-foreground">
                    se generează după ce completezi ce lipsește mai jos.
                    {onlyWaiting || hasBlocking ? '' : ' Celelalte documente nu îl așteaptă.'}
                  </span>
                </p>
                <MissingDataList
                  variant="flat"
                  collapseOver={4}
                  groups={each.groups}
                  testId="readiness-waiting"
                  onFollow={onFollow}
                  renderAction={renderAction}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
