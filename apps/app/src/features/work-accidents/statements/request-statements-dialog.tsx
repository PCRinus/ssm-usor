import { countOf } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { requestWorkAccidentStatements } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
import { FieldMark } from '@/components/form-field';
import { Masked } from '@/components/replay';

import {
  agreementStandingLines,
  type StatementCandidate,
  statementFailure,
  statementSmsTrialMessage,
} from './statement-format';
import { useStatementsCache } from './statements-cache';

type AskedRole = 'victim' | 'witness' | 'other';
type UnreachedWorkers = { other: string[]; trial: string[] };

export type RequestStatementsDialogProps = {
  clientId: string;
  caseId: string;
  candidates: StatementCandidate[];
  // The API refuses a second open request for a worker, so those are not offered.
  waitingEmployeeIds: ReadonlySet<string>;
  open: boolean;
  onClose: () => void;
  onPaper: (employeeId: string) => void;
};

export function RequestStatementsDialog(props: RequestStatementsDialogProps) {
  return (
    <ResponsiveFormDialog open={props.open} onClose={props.onClose}>
      {props.open && <RequestForm {...props} />}
    </ResponsiveFormDialog>
  );
}

function RequestForm({
  clientId,
  caseId,
  candidates,
  waitingEmployeeIds,
  onClose,
  onPaper,
}: RequestStatementsDialogProps) {
  const { request } = useApi();
  const cache = useStatementsCache(clientId, caseId);
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<Map<string, AskedRole>>(new Map());
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [unreached, setUnreached] = useState<UnreachedWorkers | null>(null);

  const askable = useMemo(
    () =>
      candidates.filter(
        (candidate) =>
          candidate.reach === 'withdrawn' || !waitingEmployeeIds.has(candidate.employeeId)
      ),
    [candidates, waitingEmployeeIds]
  );
  const shown = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('ro');
    if (!needle) return askable;
    return askable.filter((candidate) =>
      `${candidate.name} ${candidate.jobTitle} ${candidate.workplace ?? ''}`
        .toLocaleLowerCase('ro')
        .includes(needle)
    );
  }, [askable, search]);

  function toggle(candidate: StatementCandidate, on: boolean) {
    setChosen((current) => {
      const next = new Map(current);
      if (on) next.set(candidate.employeeId, candidate.victimId ? 'victim' : 'witness');
      else next.delete(candidate.employeeId);
      return next;
    });
  }

  async function send() {
    if (chosen.size === 0 || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      const byId = new Map(candidates.map((candidate) => [candidate.employeeId, candidate]));
      const response = await requestWorkAccidentStatements(
        clientId,
        caseId,
        {
          requests: [...chosen].map(([employeeId, role]) => ({
            employeeId,
            role,
            victimId: role === 'victim' ? (byId.get(employeeId)?.victimId ?? null) : null,
          })),
        },
        request
      );
      const { unreached: missed, smsTrialRefused, ...list } = response;
      void cache.store(list);
      if (missed.length === 0) return onClose();
      const failures: UnreachedWorkers = { other: [], trial: [] };
      for (const statement of list.statements) {
        if (!missed.includes(statement.id)) continue;
        const names = smsTrialRefused?.includes(statement.id) ? failures.trial : failures.other;
        names.push(statement.declarantName);
      }
      setUnreached(failures);
    } catch (cause) {
      setFailure(statementFailure(cause, 'Nu am putut trimite cererile. Încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  if (unreached) {
    return (
      <FormDialogContent
        data-testid="request-statements-dialog"
        className="sm:max-w-lg"
        title="Cereri netrimise"
        dirty={false}
        saving={busy}
        footer={
          <>
            <Button type="button" onClick={onClose}>
              Am înțeles
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          {unreached.other.length > 0 && (
            <Notice variant="warning" data-testid="request-statements-unreached">
              <Masked>{unreached.other.join(', ')}</Masked>: verifică datele de contact și trimite
              din nou sau ia declarația pe hârtie.
            </Notice>
          )}
          {unreached.trial.length > 0 && (
            <Notice variant="warning" data-testid="request-statements-unreached">
              <Masked>{unreached.trial.join(', ')}</Masked>: {statementSmsTrialMessage}
            </Notice>
          )}
        </div>
      </FormDialogContent>
    );
  }

  return (
    <FormDialogContent
      data-testid="request-statements-dialog"
      className="sm:max-w-xl"
      title="Cere declarații"
      description={
        <>
          Lucrătorii din portal primesc cererea pe email sau prin SMS. Ceilalți primesc întâi
          invitația în portal.
        </>
      }
      dirty={chosen.size > 0}
      saving={busy}
      error={
        failure && (
          <Notice variant="destructive" data-testid="request-statements-error">
            {failure}
          </Notice>
        )
      }
      footer={
        <>
          <FormDialogCancel disabled={busy} />
          <Button
            type="button"
            data-testid="request-statements-send"
            disabled={busy || chosen.size === 0}
            onClick={() => void send()}
          >
            {busy
              ? 'Se trimite…'
              : chosen.size === 0
                ? 'Cere declarații'
                : `Cere ${countOf(chosen.size, 'declarație', 'declarații')}`}
          </Button>
        </>
      }
    >
      <fieldset className="grid gap-3">
        {askable.length > 0 && (
          <legend className="mb-2 text-sm font-medium">
            Alege cel puțin un lucrător
            <FieldMark mark="required" />
          </legend>
        )}
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label="Caută un lucrător"
            placeholder="Caută un lucrător"
            className="pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {askable.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Toți lucrătorii activi au deja o declarație cerută.
          </p>
        ) : (
          <ul
            className="max-h-80 divide-y overflow-y-auto rounded-md border"
            data-testid="request-statements-candidates"
          >
            {shown.map((candidate) => {
              const role = chosen.get(candidate.employeeId);
              const id = `ask-${candidate.employeeId}`;
              const withdrawn = candidate.reach === 'withdrawn';
              return (
                <li
                  key={candidate.employeeId}
                  data-testid="request-statements-candidate"
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5"
                >
                  <Checkbox
                    id={id}
                    checked={role !== undefined}
                    disabled={withdrawn}
                    onCheckedChange={(checked) => toggle(candidate, checked === true)}
                  />
                  <label htmlFor={id} className="min-w-0 flex-1 text-sm">
                    <Masked className="font-medium">{candidate.name}</Masked>
                    <span className="text-muted-foreground">
                      , {[candidate.jobTitle, candidate.workplace].filter(Boolean).join(', ')}
                    </span>
                    {(candidate.reach === 'invited' || candidate.reach === 'invitable') && (
                      <span
                        className="block text-xs text-muted-foreground"
                        data-testid="request-statements-portal"
                      >
                        {candidate.reach === 'invited'
                          ? 'A primit invitația în portal; nu s-a conectat încă.'
                          : 'Nu e încă în portal: primește invitația.'}
                      </span>
                    )}
                    {candidate.reach === 'unreachable' ? (
                      <span className="block text-xs text-muted-foreground">
                        Nu are email sau telefon: declarația se ia pe hârtie.
                      </span>
                    ) : (
                      candidate.agreement && (
                        <span
                          className="block text-xs text-muted-foreground"
                          data-testid="request-statements-agreement"
                        >
                          {agreementStandingLines[candidate.agreement]}
                        </span>
                      )
                    )}
                  </label>
                  {withdrawn && (
                    <div className="max-sm:basis-full max-sm:pl-7">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="max-sm:w-full"
                        onClick={() => onPaper(candidate.employeeId)}
                      >
                        Declarație pe hârtie
                      </Button>
                    </div>
                  )}
                  {role !== undefined && (
                    <div className="basis-full pl-7 sm:w-36 sm:shrink-0 sm:basis-auto sm:pl-0">
                      <NativeSelect
                        size="sm"
                        aria-label={`Rolul lui ${candidate.name}`}
                        value={role}
                        onChange={(event) =>
                          setChosen((current) =>
                            new Map(current).set(
                              candidate.employeeId,
                              event.target.value as AskedRole
                            )
                          )
                        }
                      >
                        {candidate.victimId && (
                          <NativeSelectOption value="victim">
                            Persoana accidentată
                          </NativeSelectOption>
                        )}
                        <NativeSelectOption value="witness">Martor</NativeSelectOption>
                        <NativeSelectOption value="other">Altă persoană</NativeSelectOption>
                      </NativeSelect>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-sm text-muted-foreground">
          Persoanele din afara firmei dau declarația pe hârtie: încarc-o din pasul declarațiilor.
        </p>
      </fieldset>
    </FormDialogContent>
  );
}
