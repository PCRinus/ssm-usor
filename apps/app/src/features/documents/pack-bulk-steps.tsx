import type { ClientDocumentJob, ClientDocumentJobAction, DocumentSet } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';
import { FolderOpen, Loader2, RefreshCw, Stamp } from 'lucide-react';

import {
  issueButtonLabel,
  issueStepDescription,
  issueStepHeading,
  type PackBulkSummary,
  runningJobHelper,
  runningJobLabel,
  updateButtonLabel,
  updateStepDescription,
  updateStepHeading,
} from './bulk-pack';
import { sectionLink } from './pack-labels';
import { statusTone } from './pack-styles';

export function PackBulkSteps({
  set,
  clientId,
  summary,
  runningJob,
  afterUnfilledSkip,
  onStart,
}: {
  set: DocumentSet;
  clientId: string;
  summary: PackBulkSummary;
  runningJob: ClientDocumentJob | null;
  afterUnfilledSkip: boolean;
  onStart: (action: ClientDocumentJobAction) => void;
}) {
  if (runningJob) {
    const handled = runningJob.done + runningJob.skipped + runningJob.failed;
    const pct = Math.round((handled / Math.max(1, runningJob.total)) * 100);
    return (
      <div
        data-testid="pack-bulk-progress"
        role="status"
        aria-live="polite"
        className="grid gap-2.5 border-y px-4 py-4 sm:mb-5 sm:px-6"
      >
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin text-primary" />
          <span>{runningJobLabel(runningJob)}</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-300',
              runningJob.action === 'update' ? statusTone.update : statusTone.issued
            )}
            style={{ width: `${Math.max(pct, 4)}%` }}
          />
        </div>
        <p className="text-xs text-muted-foreground">{runningJobHelper(runningJob.action)}</p>
      </div>
    );
  }

  const hasUpdate = summary.updateRows.length > 0;
  const hasActionableUpdate = summary.actionableUpdate.length > 0;
  const hasIssue = summary.issueRows.length > 0;
  if (!hasUpdate && !hasIssue) return null;

  return (
    <div data-testid="pack-bulk-steps" className="divide-y divide-row-rule border-y sm:mb-5">
      {hasUpdate && (
        <div
          data-testid="pack-bulk-step-update"
          className="grid gap-3 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4 sm:px-6"
        >
          <div className="grid gap-0.5">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <span
                aria-hidden="true"
                className={cn('size-2.5 shrink-0 rounded-[3px]', statusTone.update)}
              />
              <span>{updateStepHeading(summary.updateRows.length)}</span>
            </div>
            <p className="pl-4.5 text-[0.8125rem] leading-snug text-muted-foreground">
              {updateStepDescription(summary)}
            </p>
          </div>
          {hasActionableUpdate ? (
            <Button
              variant="default"
              size="sm"
              data-testid="pack-bulk-update"
              className="max-sm:h-11 max-sm:w-full"
              onClick={() => onStart('update')}
            >
              <RefreshCw aria-hidden="true" />
              {updateButtonLabel(summary.actionableUpdate.length)}
            </Button>
          ) : (
            summary.firstEditedSection && (
              <Button
                asChild
                variant="secondary"
                size="sm"
                data-testid="pack-bulk-open-edited-section"
                className="max-sm:h-11 max-sm:w-full"
              >
                <Link {...sectionLink(set, clientId, summary.firstEditedSection)}>
                  <FolderOpen aria-hidden="true" />
                  Deschide secțiunea
                </Link>
              </Button>
            )
          )}
        </div>
      )}
      {hasIssue && (
        <div
          data-testid="pack-bulk-step-issue"
          className="grid gap-3 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4 sm:px-6"
        >
          <div className="grid gap-0.5">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <span
                aria-hidden="true"
                className={cn('size-2.5 shrink-0 rounded-[3px]', statusTone.draft)}
              />
              <span>{issueStepHeading(summary.issueRows.length)}</span>
            </div>
            <p className="pl-4.5 text-[0.8125rem] leading-snug text-muted-foreground">
              {issueStepDescription(set, afterUnfilledSkip, Boolean(summary.deferredAnnualReport))}
            </p>
          </div>
          <Button
            variant={hasActionableUpdate ? 'secondary' : 'default'}
            size="sm"
            data-testid="pack-bulk-issue"
            className="max-sm:h-11 max-sm:w-full"
            onClick={() => onStart('issue')}
          >
            <Stamp aria-hidden="true" />
            {issueButtonLabel(summary.actionableIssue.length)}
          </Button>
        </div>
      )}
    </div>
  );
}
