import { Button } from '@ssm-usor/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@ssm-usor/ui/components/dropdown-menu';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
import { useState } from 'react';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { HelpLink } from '@/components/help-link';

import type { AccidentCase } from './steps/step-parts';
import { caseFailure, useCaseActions } from './use-case-actions';
import { endingLabels } from './work-accident-labels';

type Ending = AccidentCase['availableEndings'][number];

const endings = {
  declaration_archived: {
    button: 'Arhivează declarația',
    action: 'Arhivează declarația',
    title: 'Arhivezi declarația?',
    detail: 'Declarația și certificatul rămân în dosar. Evenimentul nu se comunică.',
  },
  registered: {
    button: 'Încheie dosarul',
    action: 'Încheie dosarul',
    title: 'Închei dosarul ca înregistrat?',
    detail: 'Dosarul devine doar pentru citire.',
  },
  not_work_accident: {
    button: 'Nu este accident de muncă',
    action: 'Încheie dosarul',
    title: 'Închei dosarul ca „Nu este accident de muncă”?',
    detail: 'Dosarul devine doar pentru citire.',
  },
} satisfies Record<Ending, { button: string; action: string; title: string; detail: string }>;

export function CaseEndingActions({ accident }: { accident: AccidentCase }) {
  const actions = useCaseActions(accident);
  const [selection, setSelection] = useState<Ending | 'reopen' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [only] = accident.availableEndings;
  const reopening = selection === 'reopen';
  const text = reopening || !selection ? null : endings[selection];

  function close() {
    setSelection(null);
    setError(null);
  }

  async function save() {
    if (!selection) return;
    setError(null);
    try {
      if (selection === 'reopen') {
        await actions.reopen(accident.updatedAt);
        toast.success('Dosarul a fost redeschis.');
      } else {
        await actions.close({ ending: selection, expectedUpdatedAt: accident.updatedAt });
        toast.success(endingLabels[selection] + '.');
      }
      close();
    } catch (cause) {
      setError(caseFailure(cause, 'Nu am putut salva dosarul. Încearcă din nou.'));
    }
  }

  return (
    <>
      {accident.ending !== 'none' && (
        <Button
          size="sm"
          variant="secondary"
          data-testid="work-accident-case-reopen"
          onClick={() => setSelection('reopen')}
        >
          <RotateCcw aria-hidden="true" />
          Redeschide dosarul…
        </Button>
      )}
      {accident.availableEndings.length > 1 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="secondary" data-testid="work-accident-case-close">
              Încheie dosarul
              <ChevronDown aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {accident.availableEndings.map((ending) => (
              <DropdownMenuItem key={ending} onSelect={() => setSelection(ending)}>
                {endingLabels[ending]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        only && (
          <Button
            size="sm"
            variant="secondary"
            data-testid="work-accident-case-close"
            onClick={() => setSelection(only)}
          >
            <Check aria-hidden="true" />
            {endings[only].button}…
          </Button>
        )
      )}
      <ConfirmDialog
        open={selection !== null}
        destructive={false}
        testId="work-accident-ending"
        title={text?.title ?? 'Redeschizi dosarul?'}
        confirmLabel={text?.action ?? 'Redeschide dosarul'}
        pendingLabel="Se salvează…"
        error={error}
        onConfirm={save}
        onClose={close}
      >
        {text?.detail ??
          (accident.ending === 'declaration_archived'
            ? 'Dosarul devine din nou editabil.'
            : 'Poți actualiza urmările. Actele emise rămân în dosar.')}
        {reopening && (
          <HelpLink
            topic="accidente.redeschidere"
            label="Ajutor: Redeschiderea dosarului"
            className="ml-1"
          />
        )}
      </ConfirmDialog>
    </>
  );
}
