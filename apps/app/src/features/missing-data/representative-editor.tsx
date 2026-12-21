import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { useId, useState } from 'react';

import { clientFormSchema } from '@/features/clients/client-form-schema';

const button = {
  type: 'button',
  variant: 'secondary',
  size: 'sm',
  className: 'max-sm:w-full h-auto min-h-8 whitespace-normal',
} as const;

export function RepresentativeEditor({
  field,
  label,
  disabled,
  onSave,
}: {
  field: 'legalRepresentativeName' | 'legalRepresentativeRole';
  label: string;
  disabled: boolean;
  onSave: (value: string) => Promise<boolean>;
}) {
  const id = useId();
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  if (value === null)
    return (
      <Button {...button} disabled={disabled} onClick={() => setValue('')}>
        Completează aici
      </Button>
    );
  async function submit() {
    const parsed = clientFormSchema.shape[field].safeParse(value);
    if (!parsed.success || !parsed.data) {
      setError(parsed.error?.issues[0]?.message ?? 'Introdu cel puțin 2 caractere.');
      return;
    }
    if (await onSave(parsed.data)) setValue(null);
  }
  return (
    <div className="grid w-full gap-2 text-sm">
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <Input
        id={id}
        autoComplete="off"
        disabled={disabled}
        value={value}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? id + '-error' : undefined}
        onChange={(event) => {
          setValue(event.target.value);
          setError(undefined);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            void submit();
          }
        }}
      />
      {error && (
        <p id={id + '-error'} role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2 max-sm:flex-col">
        <Button {...button} disabled={disabled} onClick={() => void submit()}>
          Salvează
        </Button>
        <Button
          {...button}
          disabled={disabled}
          onClick={() => {
            setValue(null);
            setError(undefined);
          }}
        >
          Renunță
        </Button>
      </div>
    </div>
  );
}
