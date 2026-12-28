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

export function BulkJobProgress({
  job,
  className,
}: {
  job: ClientDocumentJob;
  className?: string;
}) {
  const handled = job.done + job.skipped + job.failed;
  const pct = Math.round((handled / Math.max(1, job.total)) * 100);
  return (
    <div
      data-testid="pack-bulk-progress"
      role="status"
      aria-live="polite"
      className={cn('grid gap-2.5 px-4 py-4 sm:px-6', className)}
    >
      <div className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin text-primary" />
        <span>{runningJobLabel(job)}</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-300',
            job.action === 'update' ? statusTone.update : statusTone.issued
          )}
          style={{ width: `${Math.max(pct, 4)}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{runningJobHelper(job.action)}</p>
    </div>
  );
}

export function SectionBulkActions({
  summary,
  running,
  onStart,
}: {
  summary: PackBulkSummary;
  running: boolean;
  onStart: (action: ClientDocumentJobAction) => void;
}) {
  if (running) return null;
  const hasUpdate = summary.actionableUpdate.length > 0;
  const hasIssue = summary.actionableIssue.length > 0;
  if (!hasUpdate && !hasIssue) return null;

  return (
    <div
      data-testid="section-bulk-actions"
      className="flex flex-col gap-2 sm:shrink-0 sm:flex-row-reverse sm:items-center"
    >
      {hasUpdate && (
        <Button
          variant="default"
          size="sm"
          data-testid="section-bulk-update"
          className="max-sm:h-11 max-sm:w-full"
          onClick={() => onStart('update')}
        >
          <RefreshCw aria-hidden="true" />
          {updateButtonLabel(summary.actionableUpdate.length)}
        </Button>
      )}
      {hasIssue && (
        <Button
          variant={hasUpdate ? 'secondary' : 'default'}
          size="sm"
          data-testid="section-bulk-issue"
          className="max-sm:h-11 max-sm:w-full"
          onClick={() => onStart('issue')}
        >
          <Stamp aria-hidden="true" />
          {issueButtonLabel(summary.actionableIssue.length)}
        </Button>
      )}
    </div>
  );
}

export function PackBulkSteps({
  set,
  clientId,
  summary,
  runningJob,
  secondary,
  afterUnfilledSkip,
  onStart,
}: {
  set: DocumentSet;
  clientId: string;
  summary: PackBulkSummary;
  runningJob: ClientDocumentJob | null;
  secondary?: boolean;
  afterUnfilledSkip: boolean;
  onStart: (action: ClientDocumentJobAction) => void;
}) {
  if (runningJob) {
    return <BulkJobProgress job={runningJob} className="border-y sm:mb-5" />;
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
              variant={secondary ? 'secondary' : 'default'}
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
            variant={secondary || hasActionableUpdate ? 'secondary' : 'default'}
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
