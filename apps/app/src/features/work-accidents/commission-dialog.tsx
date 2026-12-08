import {
  minimumWorkAccidentCommissionSize,
  type ReplaceWorkAccidentCommissionRequest,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { replayMask } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';

import type { OrganizationMember } from './commission-members';
import type { AccidentCase } from './steps/step-parts';
import { caseFailure, useCaseActions } from './use-case-actions';

type Kind = 'organization_member' | 'named';
type Row = { key: string; kind: Kind; userId: string; name: string; jobTitle: string };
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
    name: member.person.type === 'named' ? member.person.name : '',
    jobTitle: member.person.type === 'named' ? member.person.jobTitle : '',
  }));
  return { rows, chair: members.find(({ role }) => role === 'chair')?.id ?? null };
}

const isBlank = (row: Row) =>
  row.kind === 'organization_member' ? !row.userId : !row.name.trim() && !row.jobTitle.trim();

function membersOf(rows: Row[], chair: string | null): Members | string {
  const filled = rows.filter((row) => !isBlank(row));
  if (filled.some((row) => row.kind === 'named' && (!row.name.trim() || !row.jobTitle.trim())))
    return 'Scrie numele și funcția fiecărei persoane din afara echipei.';
  const users = filled.flatMap((row) => (row.kind === 'organization_member' ? [row.userId] : []));
  if (new Set(users).size !== users.length) return 'Un membru al echipei apare de două ori.';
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
    <FormDialog open={open} onClose={onClose}>
      {open && <CommissionForm accident={accident} people={people} onClose={onClose} />}
    </FormDialog>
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
  const [initial] = useState(() => rowsOf(accident, people));
  const [rows, setRows] = useState(initial.rows);
  const [chair, setChair] = useState(initial.chair);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useHoldOpen(busy);
  const filled = rows.filter((row) => !isBlank(row)).length;

  const change = (key: string, patch: Partial<Row>) =>
    setRows((previous) => previous.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  async function save(event: FormEvent) {
    event.preventDefault();
    const members = membersOf(rows, chair);
    if (typeof members === 'string') {
      setError(members);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await actions.commission({ members });
      toast.success('Comisia a fost salvată.');
      onClose();
    } catch (cause) {
      setError(caseFailure(cause, 'Nu am putut salva comisia. Încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="work-accident-commission-dialog"
      className="sm:max-w-2xl"
    >
      <form onSubmit={(event) => void save(event)} aria-busy={busy} noValidate>
        <DialogHeader>
          <DialogTitle>Comisia de cercetare</DialogTitle>
          <DialogDescription>
            Alege oameni din echipă sau scrie numele și funcția celor din afara ei. Președintele
            semnează primul.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-3" {...replayMask}>
          {rows.map((row, index) => (
            <fieldset
              key={row.key}
              data-testid="commission-row"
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
                  <Label htmlFor={`commission-user-${row.key}`}>Persoana</Label>
                  <NativeSelect
                    id={`commission-user-${row.key}`}
                    data-testid="commission-user"
                    value={row.userId}
                    disabled={busy}
                    onChange={(event) => change(row.key, { userId: event.target.value })}
                  >
                    <NativeSelectOption value="">Alege din echipă</NativeSelectOption>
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
                    <Label htmlFor={`commission-name-${row.key}`}>Nume și prenume</Label>
                    <Input
                      id={`commission-name-${row.key}`}
                      data-testid="commission-name"
                      autoComplete="off"
                      value={row.name}
                      disabled={busy}
                      onChange={(event) => change(row.key, { name: event.target.value })}
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor={`commission-title-${row.key}`}>Funcția</Label>
                    <Input
                      id={`commission-title-${row.key}`}
                      data-testid="commission-title"
                      autoComplete="off"
                      value={row.jobTitle}
                      disabled={busy}
                      onChange={(event) => change(row.key, { jobTitle: event.target.value })}
                    />
                  </div>
                </>
              )}
              <div className="flex items-center gap-3 sm:h-9">
                <span className="flex items-center gap-2">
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
                  <Label htmlFor={`commission-chair-${row.key}`} className="font-normal">
                    Președinte
                  </Label>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  data-testid="commission-remove"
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
        </DialogBody>
        {error && (
          <Notice variant="destructive" data-testid="commission-error" className="mt-4">
            {error}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="commission-save" disabled={busy}>
            {busy ? 'Se salvează…' : 'Salvează comisia'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
