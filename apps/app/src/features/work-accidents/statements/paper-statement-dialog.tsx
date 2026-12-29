import type { WorkAccidentRoute } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { useState } from 'react';

import {
  type PaperWorkAccidentStatementRequest,
  recordPaperWorkAccidentStatement,
  uploadWorkAccidentStatementPaperOriginal,
  type WorkAccidentStatementsResponse,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { replayMask } from '@/app/observability/replay-masking';
import {
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from '@/components/form-dialog';
import { FieldMark } from '@/components/form-field';
import { maskPeople } from '@/components/mask-people';
import { Masked } from '@/components/replay';

import type { AccidentCase } from '../steps/step-parts';
import {
  type StatementCandidate,
  type StatementDetail,
  statementFailure,
} from './statement-format';
import { useStatementsCache } from './statements-cache';

type Who = { kind: 'requested'; statementId: string } | { kind: 'employee'; employeeId: string };
type PaperRole = 'victim' | 'witness' | 'other';

type Common = { clientId: string; caseId: string; open: boolean; onClose: () => void };

export type PaperStatementDialogProps =
  | (Common & {
      declaration?: undefined;
      route: WorkAccidentRoute;
      statements: StatementDetail[];
      candidates: StatementCandidate[];
      // Only a scan is missing: the typed text is already recorded.
      original: StatementDetail | null;
      initialEmployeeId?: string;
    })
  | (Common & {
      // The art. 134 declaration is the victim's own, and only its scan is kept.
      declaration: { victim: AccidentCase['victims'][number]; current: StatementDetail | null };
    });

export function PaperStatementDialog(props: PaperStatementDialogProps) {
  return (
    <ResponsiveFormDialog open={props.open} onClose={props.onClose}>
      {props.open && <PaperForm {...props} />}
    </ResponsiveFormDialog>
  );
}

const whoKey = (who: Who) =>
  who.kind === 'requested' ? `s:${who.statementId}` : `e:${who.employeeId}`;

function PaperForm(props: PaperStatementDialogProps) {
  const { clientId, caseId, onClose } = props;
  const declaration = props.declaration ?? null;
  const route = props.declaration ? null : props.route;
  const statements = props.declaration ? [] : props.statements;
  const candidates = props.declaration ? [] : props.candidates;
  const original = props.declaration ? null : props.original;
  const initialEmployeeId = props.declaration ? undefined : props.initialEmployeeId;
  const { request } = useApi();
  const cache = useStatementsCache(clientId, caseId);
  const requested = statements.filter((statement) => statement.state === 'requested');
  const options: { who: Who; label: string; victimId: string | null }[] = [
    ...requested.map((statement) => ({
      who: { kind: 'requested' as const, statementId: statement.id },
      label: `${statement.declarantName} (cerută)`,
      victimId: statement.victimId,
    })),
    ...candidates
      .filter((candidate) => !requested.some((s) => s.employeeId === candidate.employeeId))
      .map((candidate) => ({
        who: { kind: 'employee' as const, employeeId: candidate.employeeId },
        label: `${candidate.name}, ${candidate.jobTitle}`,
        victimId: candidate.victimId,
      })),
  ];
  const [initialWho] = useState(() => {
    const pending = requested.find((statement) => statement.employeeId === initialEmployeeId);
    if (pending) return `s:${pending.id}`;
    if (initialEmployeeId) return `e:${initialEmployeeId}`;
    return options[0] ? whoKey(options[0].who) : '';
  });
  const roleFor = (key: string): PaperRole =>
    options.find((option) => whoKey(option.who) === key)?.victimId ? 'victim' : 'witness';
  const [whoValue, setWhoValue] = useState(initialWho);
  const [initialRole] = useState<PaperRole>(() => roleFor(initialWho));
  const [role, setRole] = useState(initialRole);
  const [text, setText] = useState('');
  const [pages, setPages] = useState('1');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const chosen = options.find((option) => whoKey(option.who) === whoValue) ?? null;
  const pageCount = Number(pages);
  const scanOnly = declaration !== null || original !== null;
  const valid = scanOnly
    ? file !== null
    : chosen !== null && text.trim() !== '' && Number.isInteger(pageCount) && pageCount >= 1;

  const store = (list: WorkAccidentStatementsResponse) => void cache.store(list);

  const recordOnly = { declarant: null, role: null, victimId: null } as const;
  function recording(): {
    body: PaperWorkAccidentStatementRequest;
    recorded: (list: WorkAccidentStatementsResponse) => string | undefined;
  } | null {
    if (declaration) {
      const { victim, current } = declaration;
      if (current?.state === 'on_paper') return null;
      return {
        body: current
          ? { statementId: current.id, ...recordOnly, statementText: null, pageCount: null }
          : {
              statementId: null,
              declarant:
                victim.person.type === 'employee'
                  ? { type: 'employee', employeeId: victim.person.employeeId }
                  : {
                      type: 'outside',
                      name: victim.person.name,
                      employerName: victim.person.employerName,
                    },
              role: 'medical_declaration',
              victimId: null,
              statementText: null,
              pageCount: null,
            },
        recorded: (list) =>
          current?.id ??
          list.statements.find(
            (statement) =>
              statement.role === 'medical_declaration' && statement.state === 'on_paper'
          )?.id,
      };
    }
    if (original || !chosen) return null;
    const { who } = chosen;
    if (who.kind === 'requested') {
      return {
        body: {
          statementId: who.statementId,
          ...recordOnly,
          statementText: text.trim(),
          pageCount,
        },
        recorded: () => who.statementId,
      };
    }
    const before = new Set(statements.map((statement) => statement.id));
    return {
      body: {
        statementId: null,
        declarant: { type: 'employee', employeeId: who.employeeId },
        role,
        victimId: role === 'victim' ? chosen.victimId : null,
        statementText: text.trim(),
        pageCount,
      },
      // The list this dialog gets leaves out the art. 134 declaration, which the answer includes.
      recorded: (list) =>
        list.statements.find(
          (statement) =>
            !before.has(statement.id) &&
            statement.role === role &&
            statement.employeeId === who.employeeId
        )?.id,
    };
  }

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      let statementId =
        original?.id ??
        (declaration?.current?.state === 'on_paper' ? declaration.current.id : null);
      const record = recording();
      if (record) {
        const list = await recordPaperWorkAccidentStatement(clientId, caseId, record.body, request);
        store(list);
        statementId = record.recorded(list) ?? null;
      }
      if (file && statementId) {
        store(
          await uploadWorkAccidentStatementPaperOriginal(
            clientId,
            caseId,
            statementId,
            file,
            { fileName: file.name },
            request
          )
        );
      }
      onClose();
    } catch (cause) {
      setFailure(statementFailure(cause, 'Nu am putut salva declarația. Încearcă din nou.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialogContent
      data-testid="paper-statement-dialog"
      className={declaration ? 'sm:max-w-lg' : 'sm:max-w-xl'}
      title={
        declaration ? (
          <>
            Declarația pe hârtie a lui <Masked>{declaration.victim.displayName}</Masked>
          </>
        ) : original ? (
          maskPeople`Originalul declarației lui ${original.declarantName}`
        ) : (
          'Declarație pe hârtie'
        )
      }
      description={
        declaration
          ? 'Încarcă scanarea declarației scrise și semnate de mână. Originalul se păstrează.'
          : original
            ? 'Încarcă scanarea declarației semnate de mână.'
            : route === 'minor'
              ? 'Scrie textul de pe declarația semnată de mână. Din el facem copia conformă pe care o certifică persoana care a luat declarația.'
              : 'Scrie textul de pe declarația semnată de mână. Din el facem copia conformă pe care o certifică un membru al comisiei.'
      }
      dirty={
        file !== null ||
        text !== '' ||
        pages !== '1' ||
        whoValue !== initialWho ||
        role !== initialRole
      }
      saving={busy}
      error={
        failure && (
          <Notice variant="destructive" data-testid="paper-statement-error">
            {failure}
          </Notice>
        )
      }
      footer={
        <>
          <FormDialogCancel disabled={busy} />
          <Button
            type="button"
            data-testid="paper-statement-save"
            disabled={busy || !valid}
            onClick={() => void save()}
          >
            {busy ? 'Se salvează…' : 'Salvează'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {!scanOnly && (
          <>
            <div className="grid gap-3 sm:grid-cols-[1fr_13rem]">
              <div className="grid gap-1.5">
                <Label className="inline" htmlFor="paper-statement-who">
                  Cine a dat-o
                  <FieldMark mark="required" />
                </Label>
                <NativeSelect
                  id="paper-statement-who"
                  required
                  data-testid="paper-statement-who"
                  value={whoValue}
                  onChange={(event) => {
                    setWhoValue(event.target.value);
                    setRole(roleFor(event.target.value));
                  }}
                >
                  {options.map((option) => (
                    <NativeSelectOption
                      key={whoKey(option.who)}
                      value={whoKey(option.who)}
                      {...replayMask}
                    >
                      {option.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              {chosen?.who.kind === 'employee' && (
                <div className="grid gap-1.5">
                  <Label className="inline" htmlFor="paper-statement-role">
                    Rolul
                    <FieldMark mark="required" />
                  </Label>
                  <NativeSelect
                    id="paper-statement-role"
                    required
                    value={role}
                    onChange={(event) => setRole(event.target.value as PaperRole)}
                  >
                    {chosen.victimId && (
                      <NativeSelectOption value="victim">Persoana accidentată</NativeSelectOption>
                    )}
                    <NativeSelectOption value="witness">Martor</NativeSelectOption>
                    <NativeSelectOption value="other">Altă persoană</NativeSelectOption>
                  </NativeSelect>
                </div>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label className="inline" htmlFor="paper-statement-text">
                Textul declarației
                <FieldMark mark="required" />
              </Label>
              <Textarea
                id="paper-statement-text"
                required
                data-testid="paper-statement-text"
                rows={8}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
            <div className="grid w-40 gap-1.5">
              <Label className="inline" htmlFor="paper-statement-pages">
                Câte pagini are
                <FieldMark mark="required" />
              </Label>
              <Input
                id="paper-statement-pages"
                required
                data-testid="paper-statement-pages"
                type="number"
                min={1}
                max={99}
                value={pages}
                onChange={(event) => setPages(event.target.value)}
              />
            </div>
          </>
        )}
        <div className="grid gap-1.5">
          <Label className="inline" htmlFor="paper-statement-file">
            {scanOnly ? 'Scanarea' : 'Scanarea originalului'}
            <FieldMark mark={scanOnly ? 'required' : 'optional'} />
          </Label>
          <Input
            id="paper-statement-file"
            data-testid="paper-statement-file"
            type="file"
            required={scanOnly}
            accept="application/pdf,image/jpeg,image/png"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </div>
      </div>
    </FormDialogContent>
  );
}
