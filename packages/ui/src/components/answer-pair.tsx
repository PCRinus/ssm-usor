import { Check } from 'lucide-react';
import { useId } from 'react';

const answerClass =
  'flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-input bg-background text-sm font-medium shadow-xs transition-colors hover:bg-muted has-checked:border-primary has-checked:bg-muted has-checked:ring-1 has-checked:ring-primary has-focus-visible:border-ring has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed has-disabled:opacity-50';

// The two answers to a question of consent. They look the same, chosen or not: consent asked with
// one answer made easier to give is not freely given (ADR 056).
export function AnswerPair({
  value,
  onChange,
  no,
  yes,
  disabled,
  testId,
  ...labels
}: {
  value: boolean | undefined;
  onChange: (value: boolean) => void;
  no: string;
  yes: string;
  disabled?: boolean;
  testId: string;
  'aria-labelledby': string;
  'aria-describedby'?: string;
}) {
  const name = useId();
  return (
    <div role="radiogroup" className="flex gap-2.5" {...labels}>
      {[false, true].map((answer) => (
        <label key={String(answer)} className={answerClass}>
          <input
            type="radio"
            name={name}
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
  );
}
