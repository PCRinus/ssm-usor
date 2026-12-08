import { cn } from '@ssm-usor/ui/lib/utils';
import { Check, ChevronDown } from 'lucide-react';
import { useState } from 'react';

import { replayMask } from '@/app/observability/replay-masking';
import { whiteBlock } from '@/components/page-spacing';

import { deadlineToneText } from './deadline-tone';
import { stepBodies } from './steps/step-bodies';
import type { AccidentCase, AccidentStep, StepBodyProps } from './steps/step-parts';

type CaseItmProps = Pick<StepBodyProps, 'itm' | 'seatItm' | 'itmFromSeat'>;
import { type DeadlineTone, stepDeadline, stepKey, stepTitle } from './work-accident-format';

const markerTone: Record<DeadlineTone, string> = {
  done: 'bg-success text-success-foreground',
  late: 'bg-destructive-soft text-destructive',
  todo: 'bg-warning text-warning-foreground',
  plain: 'bg-secondary text-section-tab-foreground',
  quiet: 'bg-secondary text-section-tab-foreground',
};

export function CaseSteps({
  accident,
  readOnly,
  itms,
}: {
  accident: AccidentCase;
  readOnly: boolean;
  itms: CaseItmProps;
}) {
  const currentKey = accident.nextStep ? stepKey(accident.nextStep) : null;
  const [opened, setOpened] = useState<ReadonlySet<string>>(
    () => new Set(currentKey ? [currentKey] : [])
  );
  const [shownCurrent, setShownCurrent] = useState(currentKey);
  if (currentKey !== shownCurrent) {
    setShownCurrent(currentKey);
    setOpened((previous) => {
      const next = new Set(previous);
      if (shownCurrent) next.delete(shownCurrent);
      if (currentKey) next.add(currentKey);
      return next;
    });
  }
  const toggle = (key: string) =>
    setOpened((previous) => {
      const next = new Set(previous);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <ol className={cn(whiteBlock, 'px-4 py-1 sm:px-6')} data-testid="work-accident-steps">
      {accident.steps.map((step, index) => {
        const key = stepKey(step);
        return (
          <StepItem
            key={key}
            number={index + 1}
            accident={accident}
            step={step}
            current={key === currentKey}
            open={opened.has(key)}
            onToggle={() => toggle(key)}
            readOnly={readOnly}
            itms={itms}
          />
        );
      })}
    </ol>
  );
}

function StepItem({
  number,
  accident,
  step,
  current,
  open,
  onToggle,
  readOnly,
  itms,
}: {
  number: number;
  accident: AccidentCase;
  step: AccidentStep;
  current: boolean;
  open: boolean;
  onToggle: () => void;
  readOnly: boolean;
  itms: CaseItmProps;
}) {
  const deadline = stepDeadline(step, accident.route);
  const Body = stepBodies[step.step];
  const bodyId = `work-accident-step-${stepKey(step).replace(':', '-')}`;
  return (
    <li
      data-testid="work-accident-step"
      data-step={step.step}
      data-state={step.state}
      data-current={current || undefined}
      className="border-t border-row-rule py-1 first:border-t-0"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        data-testid="work-accident-step-toggle"
        onClick={onToggle}
        className="grid min-h-11 w-full grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-sm py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:gap-x-4"
      >
        <span
          aria-hidden="true"
          className={cn(
            'grid size-8 place-items-center rounded-full text-sm font-semibold tabular-nums',
            current || step.state === 'done' || step.state === 'overdue'
              ? markerTone[deadline.tone]
              : markerTone.plain
          )}
        >
          {step.state === 'done' ? <Check className="size-4" /> : number}
        </span>
        <span className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'min-w-0 wrap-anywhere',
              current ? 'text-base font-semibold' : 'text-sm font-medium'
            )}
            {...replayMask}
          >
            {step.state === 'done' && <span className="sr-only">Făcut: </span>}
            {stepTitle(step, accident.victims)}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform',
              open && 'rotate-180'
            )}
          />
        </span>
        {deadline.text && (
          <span
            data-testid="work-accident-step-deadline"
            data-tone={deadline.tone}
            className={cn(
              'col-start-2 text-[0.8125rem] sm:col-start-3 sm:text-right',
              deadlineToneText[deadline.tone],
              deadline.tone === 'todo' && !current && 'text-muted-foreground'
            )}
          >
            {deadline.text}
          </span>
        )}
      </button>
      {open && (
        <div id={bodyId} className="mt-2 grid min-w-0 gap-3 pb-3 sm:ml-12">
          <Body accident={accident} step={step} readOnly={readOnly} current={current} {...itms} />
        </div>
      )}
    </li>
  );
}
