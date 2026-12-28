import type { InstructionDomain } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';

import {
  getListEvaluationProfileChoicesQueryKey,
  useListEvaluationProfileChoices,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { FormDialogContent, ResponsiveFormDialog } from '@/components/form-dialog';
import { ProfileChoices } from '@/features/evaluation-profiles/profile-choices';
import { moduleCountLabel } from '@/features/instructions/instruction-schema';
import { ModuleChecklist, ModuleSearch } from '@/features/instructions/module-checklist';
import { useModuleChoices } from '@/features/instructions/use-module-choices';

import { type JobPositionRow, positionNoun } from './job-position-list';

interface BulkDialogProps {
  open: boolean;
  rows: readonly JobPositionRow[];
  busy: boolean;
  // Resolves to why nothing could be saved, or to null once done.
  onApply: (picked: string) => Promise<string | null>;
  onClose: () => void;
}

type BulkInstructionsProps = Omit<BulkDialogProps, 'onApply'> & {
  domain: InstructionDomain;
  onApply: (moduleIds: string[]) => Promise<string | null>;
};

// The draft lives in the form inside, which the dialog remounts on each opening. The dialog
// itself stays mounted so that a phone's drawer can slide out.
export function BulkInstructionsDialog(props: BulkInstructionsProps) {
  return (
    <ResponsiveFormDialog open={props.open} onClose={props.onClose}>
      <BulkInstructionsForm {...props} />
    </ResponsiveFormDialog>
  );
}

function BulkInstructionsForm({
  open,
  domain,
  rows,
  busy,
  onApply,
  onClose,
}: BulkInstructionsProps) {
  const modules = useModuleChoices(domain, open);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const label = domain === 'su' ? 'SU' : 'SSM';
  const testId = (suffix: string) => `bulk-instructions-${suffix}`;

  async function save() {
    setError(null);
    const refused = await onApply([...selected]);
    if (refused === null) return onClose();
    setSelected(new Set());
    setError(refused);
    await modules.refetch();
  }

  return (
    <FormDialogContent
      data-testid={testId('dialog')}
      className="sm:max-w-xl"
      title={`Instrucțiuni ${label} pentru ${positionNoun(rows.length)}`}
      description="Instrucțiunile bifate se adaugă la fiecare post ales. Cele pe care un post le aplică deja rămân."
      saving={busy}
      toolbar={
        <div className="grid gap-4">
          <span role="status" className="text-sm text-muted-foreground">
            {moduleCountLabel(selected.size)} {selected.size <= 1 ? 'aleasă' : 'alese'}
          </span>
          {Boolean(modules.data?.items.length) && (
            <ModuleSearch testId={testId} value={query} onChange={setQuery} />
          )}
        </div>
      }
      error={error && <Notice variant="destructive">{error}</Notice>}
      footer={
        <>
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button
            type="button"
            data-testid={testId('save')}
            disabled={busy || selected.size === 0}
            onClick={() => void save()}
          >
            {busy ? 'Se salvează…' : 'Adaugă la posturi'}
          </Button>
        </>
      }
    >
      <ModuleChecklist
        modules={modules}
        query={query}
        selected={selected}
        disabled={busy}
        testId={testId}
        empty={
          <Notice
            variant="info"
            data-testid={testId('pick-empty')}
            action={
              <Button asChild variant="outline">
                <Link to={domain === 'su' ? '/instructiuni/su' : '/instructiuni/ssm'}>
                  Deschide Instrucțiuni proprii
                </Link>
              </Button>
            }
          >
            Nu ai încă instrucțiuni proprii {label}. Scrie-le în Instrucțiuni proprii, apoi alege-le
            aici.
          </Notice>
        }
        onToggle={(moduleId, checked) => {
          const next = new Set(selected);
          if (checked) next.add(moduleId);
          else next.delete(moduleId);
          setSelected(next);
        }}
      />
    </FormDialogContent>
  );
}

export function BulkEvaluationDialog(props: BulkDialogProps) {
  return (
    <ResponsiveFormDialog open={props.open} onClose={props.onClose}>
      <BulkEvaluationForm {...props} />
    </ResponsiveFormDialog>
  );
}

function BulkEvaluationForm({ open, rows, busy, onApply, onClose }: BulkDialogProps) {
  const { request, key } = useApi();
  const profiles = useListEvaluationProfileChoices({
    request,
    query: { queryKey: key(getListEvaluationProfileChoicesQueryKey()), enabled: open },
  });
  const [selected, setSelected] = useState('');
  const [error, setError] = useState<string | null>(null);
  const evaluated = rows.filter(({ evaluation }) => (evaluation?.factorCount ?? 0) > 0).length;

  async function save() {
    setError(null);
    const refused = await onApply(selected);
    if (refused === null) return onClose();
    setSelected('');
    setError(refused);
    await profiles.refetch();
  }

  return (
    <FormDialogContent
      data-testid="bulk-evaluation-dialog"
      className="sm:max-w-lg"
      title={`Aplică evaluarea la ${positionNoun(rows.length)}`}
      description="Factorii evaluării alese, cu clasele și măsurile lor, ajung în fișa fiecărui post ales. Posturile fără fișă primesc una."
      saving={busy}
      error={error && <Notice variant="destructive">{error}</Notice>}
      footer={
        <>
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button
            type="button"
            data-testid="bulk-evaluation-save"
            disabled={busy || !selected}
            onClick={() => void save()}
          >
            {busy ? 'Se aplică…' : 'Aplică evaluarea'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {evaluated > 0 && (
          <Notice variant="warning" data-testid="bulk-evaluation-existing">
            {evaluated === 1
              ? 'Un post ales are deja factori. Cei noi se adaugă după ei, chiar dacă se repetă.'
              : `${positionNoun(evaluated)} alese au deja factori. Cei noi se adaugă după ei, chiar dacă se repetă.`}
          </Notice>
        )}
        <ProfileChoices
          profiles={profiles}
          selected={selected}
          disabled={busy}
          onSelect={setSelected}
        />
      </div>
    </FormDialogContent>
  );
}
