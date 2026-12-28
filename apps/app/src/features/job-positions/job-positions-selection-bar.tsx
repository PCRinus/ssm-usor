import { countOf } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';

import type { BulkAction } from './use-bulk-position-actions';

const actions: { action: BulkAction; label: string }[] = [
  { action: 'equipment', label: 'Nu necesită EIP' },
  { action: 'ssm', label: 'Instrucțiuni SSM' },
  { action: 'su', label: 'Instrucțiuni SU' },
  { action: 'evaluation', label: 'Aplică evaluarea' },
];

export function JobPositionsSelectionBar({
  count,
  running,
  evaluationsKnown,
  onClear,
  onAction,
}: {
  count: number;
  running: BulkAction | null;
  // Without them a post that has an evaluation would be given a second one.
  evaluationsKnown: boolean;
  onClear: () => void;
  onAction: (action: BulkAction) => void;
}) {
  return (
    <div
      role="region"
      aria-label="Posturi alese"
      aria-busy={running !== null}
      data-testid="job-positions-selection"
      className="flex min-h-17 flex-wrap items-center gap-x-4 gap-y-2 border-b bg-brand-lime px-5 py-3"
    >
      <p aria-live="polite" className="text-sm">
        <b className="text-[15px] font-semibold tabular-nums">
          {countOf(count, 'post ales', 'posturi alese')}
        </b>
      </p>
      <Button
        variant="link"
        className="h-auto p-0 text-foreground underline"
        data-testid="job-positions-clear-selection"
        disabled={running !== null}
        onClick={onClear}
      >
        Deselectează
      </Button>
      <div className="grid w-full grid-cols-2 gap-2 lg:ml-auto lg:flex lg:w-auto">
        {actions.map(({ action, label }) => (
          <Button
            key={action}
            variant="secondary"
            data-testid={`job-positions-bulk-${action}`}
            disabled={running !== null || (action === 'evaluation' && !evaluationsKnown)}
            onClick={() => onAction(action)}
          >
            {running === action ? 'Se salvează…' : label}
          </Button>
        ))}
      </div>
    </div>
  );
}
