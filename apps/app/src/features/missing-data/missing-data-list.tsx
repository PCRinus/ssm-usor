import { Button } from '@ssm-usor/ui/components/button';
import { toast } from '@ssm-usor/ui/lib/toast';
import { cn } from '@ssm-usor/ui/lib/utils';
import { type HistoryState, Link, type ParsedLocation } from '@tanstack/react-router';
import { Check, ChevronRight, Copy } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { keepOpener, openedHere } from '@/app/opener';

import type { MissingAction, MissingGroup, MissingRow, MissingTarget } from './missing-rows';

const boxedRowClass = 'flex min-h-12 items-center gap-3 px-4 py-2.5';
const flatRowClass = 'flex min-h-12 items-center gap-3 px-2 py-2.5 sm:px-3';

function RowText({ row }: { row: MissingRow }) {
  return (
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className="text-sm font-medium wrap-anywhere">{row.label}</span>
      {row.detail && (
        <span className="text-sm leading-snug text-muted-foreground">{row.detail}</span>
      )}
    </span>
  );
}

function CopyMissingButton({ text, testId }: { text: string; testId: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('Lista datelor lipsă a fost copiată.');
    } catch {
      toast.error('Nu am putut copia lista în clipboard.');
    }
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      data-testid={`${testId}-copy`}
      onClick={() => void copy()}
    >
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {copied ? 'Copiat' : 'Copiază ce lipsește'}
    </Button>
  );
}

// The rows mostly lead to another place of the same record, which keeps where the record was
// opened from; a position and its sheets are records of their own, opened from the row. A list
// shown on another record says how its rows open.
const rowOpening = (target: MissingTarget) =>
  target.to.startsWith('/clienti/$clientId/posturi/') ? openedHere : keepOpener;

export function MissingDataList({
  groups,
  testId,
  variant = 'boxed',
  collapseOver,
  onFollow,
  renderAction,
  linkState = rowOpening,
}: {
  groups: readonly MissingGroup[];
  testId: string;
  variant?: 'boxed' | 'flat';
  /** When set, each group is collapsible and groups with more rows than this start collapsed. */
  collapseOver?: number;
  onFollow?: (row: MissingRow) => void;
  renderAction?: (action: MissingAction, row: MissingRow) => ReactNode;
  linkState?: (target: MissingTarget) => (current: ParsedLocation['state']) => HistoryState;
}) {
  // Unique per list: a page can show one list per client.
  const id = useId();
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  const flat = variant === 'flat';
  const rowClass = flat ? flatRowClass : boxedRowClass;

  function isExpanded(group: MissingGroup) {
    if (collapseOver === undefined) return true;
    const explicit = toggled.get(group.place);
    if (explicit !== undefined) return explicit;
    return group.rows.length <= collapseOver;
  }

  function toggleGroup(group: MissingGroup) {
    const nextOpen = !isExpanded(group);
    setToggled((current) => {
      const next = new Map(current);
      next.set(group.place, nextOpen);
      return next;
    });
  }

  return (
    <div className={flat ? 'grid divide-y divide-row-rule' : 'grid gap-5'}>
      {groups.map((group) => {
        const headingId = `${id}-${group.place}`;
        const listId = `${id}-${group.place}-list`;
        const collapsible = collapseOver !== undefined;
        const expanded = isExpanded(group);
        return (
          <section
            key={group.place}
            data-testid={`${testId}-place`}
            data-place={group.place}
            aria-labelledby={headingId}
            className={cn('grid gap-2', flat && 'py-3.5 first:pt-0 last:pb-0')}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <div className="grid min-w-0 flex-1 gap-0.5">
                {collapsible ? (
                  <button
                    type="button"
                    data-testid={`${testId}-group-toggle`}
                    aria-expanded={expanded}
                    aria-controls={listId}
                    onClick={() => toggleGroup(group)}
                    className="flex min-h-9 w-full items-center gap-2 rounded-md text-left outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    <ChevronRight
                      aria-hidden="true"
                      className={cn(
                        'size-4 shrink-0 text-muted-foreground transition-transform',
                        expanded && 'rotate-90'
                      )}
                    />
                    <h3 id={headingId} className="text-sm font-medium text-section-tab-foreground">
                      {group.heading}
                    </h3>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-section-tab-foreground tabular-nums">
                      {group.rows.length}
                    </span>
                  </button>
                ) : (
                  <h3 id={headingId} className="text-sm font-medium text-muted-foreground">
                    {group.heading}
                  </h3>
                )}
                {group.hint && (
                  <p className={cn('text-xs text-muted-foreground', collapsible && 'pl-6')}>
                    {group.hint}
                  </p>
                )}
              </div>
              {group.copyText && <CopyMissingButton text={group.copyText} testId={testId} />}
            </div>
            {expanded && (
              <ul
                id={listId}
                className={
                  flat
                    ? 'divide-y divide-row-rule border-t border-row-rule'
                    : 'divide-y overflow-hidden rounded-lg border'
                }
              >
                {group.rows.map((row) => {
                  const action = row.action && renderAction?.(row.action, row);
                  return (
                    <li key={row.key} className={action ? 'sm:flex sm:items-center' : undefined}>
                      {row.target ? (
                        <Link
                          {...row.target}
                          state={row.target.to === '.' ? row.target.state : linkState(row.target)}
                          data-testid={`${testId}-row`}
                          onClick={() => onFollow?.(row)}
                          className={`${rowClass} outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset sm:flex-1`}
                        >
                          <RowText row={row} />
                          <ChevronRight
                            aria-hidden="true"
                            className="size-4 shrink-0 text-muted-foreground"
                          />
                        </Link>
                      ) : (
                        <div data-testid={`${testId}-row`} className={`${rowClass} sm:flex-1`}>
                          <RowText row={row} />
                        </div>
                      )}
                      {action && (
                        <div
                          data-testid={`${testId}-row-action`}
                          className={cn(
                            'flex justify-end pb-3 sm:py-0 sm:pl-0',
                            flat ? 'px-2 sm:px-3' : 'px-4'
                          )}
                        >
                          {action}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
