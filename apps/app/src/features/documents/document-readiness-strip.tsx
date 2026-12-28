import type { DocumentSet } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';

import {
  countRows,
  type MissingGroup,
  type MissingRow,
} from '@/features/missing-data/missing-rows';
import { rowOpening } from '@/features/missing-data/row-opening';
import { useStartWayBack } from '@/features/missing-data/way-back';

export function DocumentReadinessStrip({
  clientId,
  userId,
  set,
  groups,
  firstActionable,
  onShow,
}: {
  clientId: string;
  userId: string;
  set: DocumentSet;
  groups: MissingGroup[];
  firstActionable: MissingRow | undefined;
  onShow: () => void;
}) {
  const startWayBack = useStartWayBack();
  const target = firstActionable?.target;
  return (
    <div
      data-testid="document-readiness"
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-warning-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:px-6 sm:py-2.5"
    >
      <div className="grid min-w-0 flex-1 grid-cols-[auto_1fr] items-center gap-x-2 gap-y-0.5">
        <span aria-hidden="true" className="size-2 rounded-full bg-warning-foreground" />
        <h2 className="text-sm font-semibold">
          {countRows(groups)} de completat pentru setul de bază
        </h2>
        <p className="col-start-2 text-xs text-muted-foreground sm:truncate">
          {groups.map((group) => group.heading + ' (' + group.rows.length + ')').join(' · ')}
        </p>
      </div>
      <div className="flex shrink-0 gap-2 max-sm:grid max-sm:grid-cols-2">
        <Button variant="secondary" className="only:col-span-2 max-sm:h-11" onClick={onShow}>
          Vezi lista
        </Button>
        {target && (
          <Button asChild className="max-sm:h-11">
            <Link
              {...target}
              aria-label="Începe completarea"
              state={target.to === '.' ? target.state : rowOpening(target)}
              onClick={() =>
                startWayBack({
                  userId,
                  clientId,
                  to: set === 'occupational_safety' ? 'documents' : 'fire-safety-documents',
                  currentKey: firstActionable.key,
                })
              }
            >
              <span>
                Începe<span className="sr-only sm:not-sr-only"> completarea</span>
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
