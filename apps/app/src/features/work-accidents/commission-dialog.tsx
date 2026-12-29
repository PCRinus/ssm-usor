import {
  minimumWorkAccidentCommissionSize,
  type ReplaceWorkAccidentCommissionRequest,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { replayMask } from '@/app/observability/replay-masking';
import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
import { FieldMark } from '@/components/form-field';

import type { OrganizationMember } from './commission-members';
import type { AccidentCase } from './steps/step-parts';
import { caseFormFailure, useCaseActions } from './use-case-actions';

type Kind = 'organization_member' | 'named';
type Row = {
  key: string;
  kind: Kind;
  userId: string;
  savedUserId?: string;
  savedName?: string;
  name: string;
  jobTitle: string;
};
type Members = ReplaceWorkAccidentCommissionRequest['members'];

const emptyRow = (kind: Kind): Row => ({
  key: crypto.randomUUID(),
  kind,
  userId: '',
  name: '',
  jobTitle: '',
});

function rowsOf(accident: AccidentCase, people: readonly OrganizationMember[]) {
  const members = [...accident.commission].sort((a, b) => a.sortOrder - b.sortOrder);
  if (members.length === 0) {
    const kind = people.length > 0 ? 'organization_member' : 'named';
    return {
      rows: Array.from({ length: minimumWorkAccidentCommissionSize }, () => emptyRow(kind)),
      chair: null,
    };
  }
  const rows = members.map<Row>((member) => ({
    key: member.id,
    kind: member.person.type,
    userId: member.person.type === 'organization_member' ? member.person.userId : '',
    savedUserId: member.person.type === 'organization_member' ? member.person.userId : undefined,
    savedName: member.displayName,
    name: member.person.type === 'named' ? member.person.name : '',
    jobTitle: member.person.type === 'named' ? member.person.jobTitle : '',
  }));
  return { rows, chair: members.find(({ role }) => role === 'chair')?.id ?? null };
}

const isBlank = (row: Row) =>
  row.kind === 'organization_member' ? !row.userId : !row.name.trim() && !row.jobTitle.trim();

function rowErrors(rows: Row[], chair: string | null) {
  const errors: Record<string, string> = {};
  const users = new Set<string>();
  for (const row of rows) {
    if (isBlank(row)) {
      if (row.key === chair) errors[row.key] = 'Completează rândul ales pentru președinte.';
    } else if (row.kind === 'named') {
      if (!row.name.trim() || !row.jobTitle.trim()) {
        errors[row.key] = 'Scrie numele și funcția.';
      }
    } else {
      if (users.has(row.userId)) errors[row.key] = 'Acest membru al echipei este deja ales.';
      users.add(row.userId);
    }
  }
  return errors;
}

function membersOf(rows: Row[], chair: string | null): Members {
  const filled = rows.filter((row) => !isBlank(row));
  return filled.map((row) => ({
    role: row.key === chair ? 'chair' : 'member',
    person:
      row.kind === 'organization_member'
        ? { type: 'organization_member', userId: row.userId }
        : { type: 'named', name: row.name.trim(), jobTitle: row.jobTitle.trim() },
  }));
}

export function CommissionDialog({
  accident,
  people,
  open,
  onClose,
}: {
  accident: AccidentCase;
  people: readonly OrganizationMember[];
  open: boolean;
  onClose: () => void;
}) {
  return (
    <ResponsiveFormDialog open={open} onClose={onClose}>
      {open && <CommissionForm accident={accident} people={people} onClose={onClose} />}
    </ResponsiveFormDialog>
  );
}

function CommissionForm({
  accident,
  people,
  onClose,
}: {
  accident: AccidentCase;
  people: readonly OrganizationMember[];
  onClose: () => void;
}) {
  const actions = useCaseActions(accident);
  const [initial] = useState(() => ({
    ...rowsOf(accident, people),
    version: accident.updatedAt,
  }));
  const [rows, setRows] = useState(initial.rows);
  const [chair, setChair] = useState(initial.chair);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const errors = submitted ? rowErrors(rows, chair) : {};

  const filled = rows.filter((row) => !isBlank(row)).length;
  const needsPerson = (row: Row) => chair === row.key || (row.kind === 'named' && !isBlank(row));

  const change = (key: string, patch: Partial<Row>) =>
    setRows((previous) => previous.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  async function save(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (Object.keys(rowErrors(rows, chair)).length > 0) return;
    setBusy(true);
    try {
      await actions.commission({
        expectedUpdatedAt: initial.version,
        members: membersOf(rows, chair),
      });
      toast.success('Comisia a fost salvată.');
      onClose();
    } catch (cause) {
      setError(caseFormFailure(cause, 'Nu am putut salva comisia. Încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialogContent
      data-testid="work-accident-commission-dialog"
      className="sm:max-w-2xl"
      title="Comisia de cercetare"
      description="Alege oameni din echipă sau scrie numele și funcția celor din afara ei."
      form={{ onSubmit: (event) => void save(event) }}
      dirty={chair !== initial.chair || JSON.stringify(rows) !== JSON.stringify(initial.rows)}
      saving={busy}
      error={
        error && (
          <Notice variant="destructive" data-testid="commission-error">
            {error}
          </Notice>
        )
      }
      footer={
        <>
          <FormDialogCancel disabled={busy} />
          <Button type="submit" data-testid="commission-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează comisia'}
          </Button>
        </>
      }
    >
      <div className="grid gap-3" {...replayMask}>
        {rows.map((row, index) => (
          <fieldset
            key={row.key}
            data-testid="commission-row"
            aria-describedby={errors[row.key] ? `commission-error-${row.key}` : undefined}
            className="grid gap-2 border-t border-row-rule pt-3 first:border-t-0 first:pt-0 sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
          >
            <legend className="sr-only">Membrul {index + 1}</legend>
            <div className="grid gap-1">
              <Label htmlFor={`commission-kind-${row.key}`}>Cine</Label>
              <NativeSelect
                id={`commission-kind-${row.key}`}
                data-testid="commission-kind"
                value={row.kind}
                disabled={busy}
                onChange={(event) => change(row.key, { kind: event.target.value as Kind })}
              >
                <NativeSelectOption value="organization_member">Din echipă</NativeSelectOption>
                <NativeSelectOption value="named">Altă persoană</NativeSelectOption>
              </NativeSelect>
            </div>
            {row.kind === 'organization_member' ? (
              <div className="grid gap-1 sm:col-span-2">
                <Label className="inline" htmlFor={`commission-user-${row.key}`}>
                  Persoana
                  <FieldMark mark={needsPerson(row) ? 'required' : 'optional'} />
                </Label>
                <NativeSelect
                  id={`commission-user-${row.key}`}
                  data-testid="commission-user"
                  required={needsPerson(row)}
                  value={row.userId}
                  disabled={busy}
                  onChange={(event) => change(row.key, { userId: event.target.value })}
                >
                  <NativeSelectOption value="">Alege din echipă</NativeSelectOption>
                  {row.userId && !people.some(({ userId }) => userId === row.userId) && (
                    <NativeSelectOption value={row.userId}>
                      {(row.userId === row.savedUserId && row.savedName) || 'Membru al echipei'}
                    </NativeSelectOption>
                  )}
                  {people.map((person) => (
                    <NativeSelectOption key={person.userId} value={person.userId}>
                      {person.fullName ?? person.email ?? person.userId}
                      {person.professionalTitle ? `, ${person.professionalTitle}` : ''}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
            ) : (
              <>
                <div className="grid gap-1">
                  <Label className="inline" htmlFor={`commission-name-${row.key}`}>
                    Nume și prenume
                    <FieldMark mark={needsPerson(row) ? 'required' : 'optional'} />
                  </Label>
                  <Input
                    id={`commission-name-${row.key}`}
                    data-testid="commission-name"
                    required={needsPerson(row)}
                    autoComplete="off"
                    value={row.name}
                    disabled={busy}
                    onChange={(event) => change(row.key, { name: event.target.value })}
                  />
                </div>
                <div className="grid gap-1">
                  <Label className="inline" htmlFor={`commission-title-${row.key}`}>
                    Funcția
                    <FieldMark mark={needsPerson(row) ? 'required' : 'optional'} />
                  </Label>
                  <Input
                    id={`commission-title-${row.key}`}
                    data-testid="commission-title"
                    required={needsPerson(row)}
                    autoComplete="off"
                    value={row.jobTitle}
                    disabled={busy}
                    onChange={(event) => change(row.key, { jobTitle: event.target.value })}
                  />
                </div>
              </>
            )}
            <div className="flex items-center gap-3 sm:h-9">
              <Label className="flex cursor-pointer items-center gap-2 font-normal max-sm:min-h-11">
                <input
                  type="radio"
                  name="commission-chair"
                  id={`commission-chair-${row.key}`}
                  data-testid="commission-chair"
                  className="size-4 accent-primary"
                  checked={chair === row.key}
                  disabled={busy}
                  onChange={() => setChair(row.key)}
                />
                Președinte
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-testid="commission-remove"
                className="max-sm:size-11"
                aria-label={`Scoate membrul ${index + 1}`}
                disabled={busy}
                onClick={() => {
                  setRows((previous) => previous.filter(({ key }) => key !== row.key));
                  if (chair === row.key) setChair(null);
                }}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
            {errors[row.key] && (
              <p
                id={`commission-error-${row.key}`}
                className="text-sm text-destructive sm:col-span-4"
              >
                {errors[row.key]}
              </p>
            )}
          </fieldset>
        ))}
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="commission-add"
            disabled={busy}
            onClick={() => setRows((previous) => [...previous, emptyRow('named')])}
          >
            <Plus aria-hidden="true" />
            Adaugă un membru
          </Button>
        </div>
        {filled < minimumWorkAccidentCommissionSize && (
          <p className="text-sm text-warning-foreground" data-testid="commission-too-small">
            Art. 116 alin. (3) cere cel puțin {minimumWorkAccidentCommissionSize} persoane în
            comisie.
          </p>
        )}
      </div>
    </FormDialogContent>
  );
}
