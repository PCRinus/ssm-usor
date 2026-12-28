import { Button } from '@ssm-usor/ui/components/button';
import { toast } from '@ssm-usor/ui/lib/toast';
import { type HistoryState, Link, type ParsedLocation } from '@tanstack/react-router';
import { Check, ChevronRight, Copy } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { keepOpener, openedHere } from '@/app/opener';

import type { MissingAction, MissingGroup, MissingRow, MissingTarget } from './missing-rows';

const rowClass = 'flex min-h-12 items-center gap-3 px-4 py-2.5';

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

function CopyMissingButton({
  text,
  testId,
  onFallback,
}: {
  text: string;
  testId: string;
  onFallback: () => void;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('Lista datelor lipsă a fost copiată.');
    } catch {
      onFallback();
      toast.error('Copierea automată nu a mers. Selectează și copiază textul de mai jos.');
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
  onFollow,
  renderAction,
  linkState = rowOpening,
}: {
  groups: readonly MissingGroup[];
  testId: string;
  onFollow?: (row: MissingRow) => void;
  renderAction?: (action: MissingAction, row: MissingRow) => ReactNode;
  linkState?: (target: MissingTarget) => (current: ParsedLocation['state']) => HistoryState;
}) {
  // Unique per list: a page can show one list per client.
  const id = useId();
  const [manualCopyPlaces, setManualCopyPlaces] = useState<ReadonlySet<string>>(new Set());

  return (
    <div className="grid gap-5">
      {groups.map((group) => {
        const headingId = `${id}-${group.place}`;
        return (
          <section
            key={group.place}
            data-testid={`${testId}-place`}
            data-place={group.place}
            aria-labelledby={headingId}
            className="grid gap-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <div className="grid min-w-0 flex-1 gap-0.5">
                <h3 id={headingId} className="text-sm font-medium text-muted-foreground">
                  {group.heading}
                </h3>
                {group.hint && <p className="text-xs text-muted-foreground">{group.hint}</p>}
              </div>
              {group.copyText && (
                <CopyMissingButton
                  text={group.copyText}
                  testId={testId}
                  onFallback={() =>
                    setManualCopyPlaces((current) => new Set(current).add(group.place))
                  }
                />
              )}
            </div>
            {group.copyText && manualCopyPlaces.has(group.place) && (
              <div
                data-testid={`${testId}-copy-fallback`}
                className="grid gap-1.5 rounded-lg border bg-muted/40 p-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <label htmlFor={`${id}-${group.place}-copy-text`}>
                    Copiază manual textul de mai jos:
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setManualCopyPlaces((current) => {
                        const next = new Set(current);
                        next.delete(group.place);
                        return next;
                      })
                    }
                  >
                    Ascunde
                  </Button>
                </div>
                <textarea
                  id={`${id}-${group.place}-copy-text`}
                  readOnly
                  rows={Math.min(6, group.copyText.split('\n').length + 1)}
                  value={group.copyText}
                  onFocus={(event) => event.currentTarget.select()}
                  className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
                />
              </div>
            )}
            <ul className="divide-y overflow-hidden rounded-lg border">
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
                        className="flex justify-end px-4 pb-3 max-sm:w-full sm:py-0 sm:pl-0"
                      >
                        {action}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
