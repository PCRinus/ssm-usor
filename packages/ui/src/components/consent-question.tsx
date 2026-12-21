import { Check } from 'lucide-react';
import { useId } from 'react';

const answerClass =
  'flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-input bg-background text-sm font-medium shadow-xs transition-colors hover:bg-muted has-checked:border-primary has-checked:bg-muted has-checked:ring-1 has-checked:ring-primary has-focus-visible:border-ring has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed has-disabled:opacity-50';

// The two answers look the same, chosen or not: consent asked with one answer made easier to give
// is not freely given (ADR 056).
export function ConsentQuestion({
  title,
  about,
  no,
  yes,
  value,
  disabled,
  testId,
  onChange,
}: {
  title: string;
  about: string;
  no: string;
  yes: string;
  value: boolean | undefined;
  disabled?: boolean;
  testId: string;
  onChange: (value: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-3 not-last:pb-5">
      <div className="grid gap-1">
        <h2 id={`${id}-title`} className="text-[0.9375rem] font-semibold">
          {title}
        </h2>
        <p id={`${id}-about`} className="text-sm leading-relaxed text-muted-foreground">
          {about}
        </p>
      </div>
      <div
        role="radiogroup"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-about`}
        className="flex gap-2.5"
      >
        {[false, true].map((answer) => (
          <label key={String(answer)} className={answerClass}>
            <input
              type="radio"
              name={id}
              data-testid={`${testId}-${answer ? 'yes' : 'no'}`}
              className="sr-only"
              checked={value === answer}
              disabled={disabled}
              onChange={() => onChange(answer)}
            />
            {value === answer && <Check aria-hidden="true" className="size-4" />}
            {answer ? yes : no}
          </label>
        ))}
      </div>
    </div>
  );
}
