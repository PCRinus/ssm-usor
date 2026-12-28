import type { InstructionDomain } from '@ssm-usor/contracts';
import { Badge } from '@ssm-usor/ui/components/badge';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ssm-usor/ui/components/table';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Link, useNavigate } from '@tanstack/react-router';
import { BookOpenText, Copy, ListChecks, PenLine, X } from 'lucide-react';
import { useState } from 'react';

import {
  getListInstructionModuleChoicesQueryKey,
  getListJobPositionsQueryKey,
  getListPositionInstructionsQueryKey,
  useApplyPositionInstructions,
  useCopyPositionInstructions,
  useListInstructionModuleChoices,
  useListJobPositions,
  useListPositionInstructions,
} from '@/api/generated/api';
import { apiErrorReason, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { replayShow } from '@/app/observability/replay-masking';
import { openedHere } from '@/app/opener';
import { EmptyState } from '@/components/empty-state';
import { FormDialogContent, ResponsiveFormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { LoadFailed } from '@/components/load-failed';
import { SectionCard } from '@/components/section-card';
import { DecisionBadge } from '@/features/job-positions/decision-badge';
import type { JobPosition } from '@/features/job-positions/job-position-schema';
import { useSavedToast } from '@/features/missing-data/saved-toast';
import { commonFailure } from '@/lib/api-errors';
import { normalizeSearch } from '@/lib/normalize-search';

import {
  type AppliedInstruction,
  byGroup,
  groupLabels,
  instructionCountOf,
  instructionStateLabel,
  moduleCountLabel,
} from './instruction-schema';
import { InstructionStartDialog } from './instruction-start-dialog';

const domainCopy = {
  ssm: {
    title: 'Instrucțiuni specifice SSM',
    testId: 'instructions',
    undecided:
      'Instrucțiunile proprii nu se pot genera până nu alegi ce instrucțiuni din bibliotecă privesc postul.',
    pickTitle: (name: string) => `Instrucțiunile postului „${name}”`,
    pickDescription:
      'Bifează instrucțiunile din bibliotecă care privesc postul. Instrucțiunile proprii ale clientului le anexează, iar tematica de instruire le citează.',
    libraryEmpty: 'Nu ai încă instrucțiuni proprii SSM.',
    copyTitle: 'Copiază instrucțiunile de la alt post',
    copyDescription:
      'Instrucțiunile celuilalt post se adaugă la ale acestuia; cele deja aplicate rămân.',
    copyEmpty: 'Niciun alt post al clientului nu aplică instrucțiuni încă.',
  },
  su: {
    title: 'Instrucțiuni specifice SU',
    testId: 'fire-instructions',
    undecided:
      'Documentele SU nu se pot genera până nu alegi ce instrucțiuni SU din bibliotecă privesc postul.',
    pickTitle: (name: string) => `Instrucțiunile SU ale postului „${name}”`,
    pickDescription:
      'Bifează instrucțiunile SU din bibliotecă care privesc postul. Instrucțiunile proprii SU ale clientului le anexează, iar tematica de instruire SU le citează.',
    libraryEmpty: 'Nu ai încă instrucțiuni proprii SU.',
    copyTitle: 'Copiază instrucțiunile SU de la alt post',
    copyDescription:
      'Instrucțiunile SU ale celuilalt post se adaugă la ale acestuia; cele deja aplicate rămân.',
    copyEmpty: 'Niciun alt post al clientului nu aplică instrucțiuni SU încă.',
  },
} satisfies Record<InstructionDomain, unknown>;

const failureMessage = (cause: unknown, fallback: string) => {
  const common = commonFailure(cause);
  if (common) return common;
  const reason = apiErrorReason(cause);
  if (reason === 'instruction_module_archived') {
    return 'O instrucțiune aleasă a fost arhivată între timp. Alege din nou.';
  }
  if (reason === 'instruction_module_other_domain') {
    return 'O instrucțiune aleasă a fost mutată în celălalt domeniu între timp. Alege din nou.';
  }
  if (cause instanceof ApiHttpError && cause.status === 409) {
    return 'Clientul este arhivat; instrucțiunile lui nu se mai schimbă.';
  }
  if (cause instanceof ApiHttpError && cause.status === 404) {
    return 'Postul nu mai există la acest client.';
  }
  return fallback;
};

// The instruction modules of one domain one job position applies (ADR 012). `readOnly` is an
// archived client.
export function PositionInstructionsCard({
  id,
  domain,
  clientId,
  position,
  readOnly,
}: {
  id: string;
  domain: InstructionDomain;
  clientId: string;
  position: JobPosition;
  readOnly: boolean;
}) {
  const { request, queryClient, key } = useApi();
  const words = domainCopy[domain];
  const testId = (suffix: string) => `${words.testId}-${suffix}`;
  const params = { domain };
  const instructions = useListPositionInstructions(clientId, position.id, params, {
    request,
    query: {
      queryKey: key(getListPositionInstructionsQueryKey(clientId, position.id, params)),
    },
  });
  const apply = useApplyPositionInstructions({ request });
  const [picking, setPicking] = useState(false);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: getListPositionInstructionsQueryKey(clientId, position.id),
      }),
      queryClient.invalidateQueries({ queryKey: getListJobPositionsQueryKey(clientId) }),
      queryClient.invalidateQueries({
        predicate: ({ queryKey }) => String(queryKey[0]).startsWith('/instruction-modules'),
      }),
    ]);

  async function remove(item: AppliedInstruction) {
    setError(null);
    const moduleIds = items
      .filter((other) => other.moduleId !== item.moduleId)
      .map((other) => other.moduleId);
    try {
      await apply.mutateAsync({
        clientId,
        jobPositionId: position.id,
        data: { domain, moduleIds },
      });
      toast.success(`„${item.title}” nu se mai aplică postului.`);
    } catch (cause) {
      setError(
        failureMessage(
          cause,
          'Nu am putut salva schimbarea. Verifică conexiunea și încearcă din nou.'
        )
      );
    }
    await refresh();
  }

  const items = instructions.data?.items ?? [];

  const pickAction = (variant: 'default' | 'secondary') =>
    !readOnly && (
      <Button
        variant={variant}
        size="sm"
        data-testid={testId('pick')}
        onClick={() => setPicking(true)}
      >
        <ListChecks aria-hidden="true" />
        Alege instrucțiunile
      </Button>
    );

  const copyAction = !readOnly && (
    <Button
      variant="secondary"
      size="sm"
      data-testid={testId('copy')}
      onClick={() => setCopying(true)}
    >
      <Copy aria-hidden="true" />
      Copiază de la alt post
    </Button>
  );

  return (
    <SectionCard
      id={id}
      help={domain === 'ssm' ? 'instructiuni.aplicare' : undefined}
      data-testid={testId('card')}
      title={
        <span>
          {words.title}
          {instructions.data && (
            <DecisionBadge
              className="ml-3 align-middle"
              decision={items.length > 0 || null}
              data-testid={testId('state')}
            >
              {instructionStateLabel(items.length)}
            </DecisionBadge>
          )}
        </span>
      }
      action={items.length > 0 && pickAction('secondary')}
    >
      {error && (
        <Notice variant="destructive" data-testid={testId('error')}>
          {error}
        </Notice>
      )}
      {instructions.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : instructions.isError ? (
        <LoadFailed
          error={instructions.error}
          busy={instructions.isFetching}
          onRetry={() => void instructions.refetch()}
        >
          Nu am putut încărca instrucțiunile postului.
        </LoadFailed>
      ) : items.length === 0 ? (
        <EmptyState
          data-testid={testId('empty')}
          icon={BookOpenText}
          actions={
            !readOnly && (
              <>
                {pickAction('default')}
                {copyAction}
              </>
            )
          }
        >
          {readOnly
            ? 'Nu s-a stabilit ce instrucțiuni privesc postul. Clientul este arhivat, așa că instrucțiunile lui nu se mai completează.'
            : words.undecided}
        </EmptyState>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Instrucțiune</TableHead>
                <TableHead>Categorie</TableHead>
                {!readOnly && (
                  <TableHead className="w-12">
                    <span className="sr-only">Acțiuni</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.moduleId} data-testid={testId('row')}>
                  <TableCell className="min-w-40 font-medium whitespace-normal">
                    <Link
                      to="/instructiuni/$moduleId"
                      state={openedHere}
                      params={{ moduleId: item.moduleId }}
                      className="hover:underline"
                      data-testid={testId('open')}
                    >
                      {item.title}
                    </Link>
                    {item.archivedAt && (
                      <Badge variant="outline" className="ml-2">
                        Arhivată
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{groupLabels[item.group]}</TableCell>
                  {!readOnly && (
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        data-testid={testId('remove')}
                        aria-label={`Scoate ${item.title}`}
                        disabled={apply.isPending}
                        onClick={() => void remove(item)}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {copyAction && <div>{copyAction}</div>}
        </>
      )}
      <PickInstructionsDialog
        domain={domain}
        clientId={clientId}
        position={position}
        applied={items}
        open={picking}
        onClose={() => setPicking(false)}
        onApplied={refresh}
      />
      <CopyInstructionsDialog
        domain={domain}
        clientId={clientId}
        position={position}
        open={copying}
        onClose={() => setCopying(false)}
        onCopied={refresh}
      />
    </SectionCard>
  );
}

function PickInstructionsDialog({
  domain,
  clientId,
  position,
  applied,
  open,
  onClose,
  onApplied,
}: {
  domain: InstructionDomain;
  clientId: string;
  position: JobPosition;
  applied: AppliedInstruction[];
  open: boolean;
  onClose: () => void;
  onApplied: () => Promise<unknown>;
}) {
  const { request, key } = useApi();
  const savedToast = useSavedToast();
  const words = domainCopy[domain];
  const testId = (suffix: string) => `${words.testId}-${suffix}`;
  const params = { domain };
  const modules = useListInstructionModuleChoices(params, {
    request,
    query: {
      queryKey: key(getListInstructionModuleChoicesQueryKey(params)),
      enabled: open,
    },
  });
  const apply = useApplyPositionInstructions({ request });
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  // What the position applies now, until the person changes it in this opening of the dialog.
  const selected = chosen ?? new Set(applied.map((item) => item.moduleId));
  const changed =
    selected.size !== applied.length || applied.some((item) => !selected.has(item.moduleId));
  const needle = normalizeSearch(query.trim());
  const items = (modules.data?.items ?? []).filter(
    (module) => !needle || normalizeSearch(module.title).includes(needle)
  );

  function toggle(moduleId: string, checked: boolean) {
    const next = new Set(selected);
    if (checked) next.add(moduleId);
    else next.delete(moduleId);
    setChosen(next);
  }

  function close() {
    setChosen(null);
    setQuery('');
    setError(null);
    onClose();
  }

  async function save() {
    setError(null);
    try {
      const result = await apply.mutateAsync({
        clientId,
        jobPositionId: position.id,
        data: { domain, moduleIds: [...selected] },
      });
      await onApplied();
      savedToast(
        result.items.length === 0
          ? 'Postul nu mai aplică nicio instrucțiune și a rămas nedecis.'
          : `Postul aplică acum ${moduleCountLabel(result.items.length).toLowerCase()}.`
      );
      close();
    } catch (cause) {
      setError(
        failureMessage(
          cause,
          'Nu am putut salva alegerea. Verifică conexiunea și încearcă din nou.'
        )
      );
    }
  }

  if (starting) {
    return (
      <InstructionStartDialog
        open
        initial={{ domain }}
        unsavedSelection={changed}
        onClose={() => setStarting(false)}
        onSubmit={(values) => {
          void navigate({ to: '/instructiuni/nou', search: values, state: openedHere });
        }}
      />
    );
  }

  return (
    <ResponsiveFormDialog open={open} onClose={close}>
      <FormDialogContent
        data-testid={testId('pick-dialog')}
        className="sm:max-w-xl"
        title={words.pickTitle(position.name)}
        description={words.pickDescription}
        saving={apply.isPending}
        toolbar={
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span role="status" className="text-sm text-muted-foreground">
                {moduleCountLabel(selected.size)} {selected.size <= 1 ? 'aleasă' : 'alese'}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={apply.isPending}
                onClick={() => setStarting(true)}
              >
                <PenLine aria-hidden="true" />
                Scrie o instrucțiune
              </Button>
            </div>
            {Boolean(modules.data?.items.length) && (
              <Input
                data-testid={testId('pick-search')}
                {...replayShow}
                type="search"
                placeholder="Caută după titlu…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Caută o instrucțiune"
              />
            )}
          </div>
        }
        error={
          error && (
            <Notice variant="destructive" data-testid={testId('pick-error')}>
              {error}
            </Notice>
          )
        }
        footer={
          <>
            <Button variant="ghost" disabled={apply.isPending} onClick={close}>
              Renunță
            </Button>
            <Button
              data-testid={testId('pick-save')}
              disabled={apply.isPending || modules.isPending}
              onClick={() => void save()}
            >
              {apply.isPending ? 'Se salvează…' : 'Salvează'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          {modules.isPending ? (
            <Skeleton className="h-32 w-full" />
          ) : modules.isError ? (
            <LoadFailed error={modules.error}>Nu am putut încărca biblioteca.</LoadFailed>
          ) : (modules.data?.items.length ?? 0) === 0 ? (
            <Notice variant="info" data-testid={testId('pick-empty')}>
              {words.libraryEmpty}
            </Notice>
          ) : (
            <>
              {byGroup(items).map(({ group, items: grouped }) => (
                <fieldset key={group} className="grid min-w-0 gap-2">
                  <legend className="mb-1 text-[13px] font-semibold text-section-tab-foreground">
                    {groupLabels[group]}
                  </legend>
                  {grouped.map((module) => (
                    <label
                      key={module.id}
                      className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm hover:bg-muted/50"
                    >
                      <Checkbox
                        data-testid={testId('pick-option')}
                        checked={selected.has(module.id)}
                        onCheckedChange={(checked) => toggle(module.id, checked === true)}
                        disabled={apply.isPending}
                      />
                      <span className="min-w-0 flex-1 wrap-anywhere">{module.title}</span>
                      <Link
                        to="/instructiuni/$moduleId"
                        state={openedHere}
                        params={{ moduleId: module.id }}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-muted-foreground hover:underline"
                        onClick={(event) => event.stopPropagation()}
                      >
                        Vezi
                      </Link>
                    </label>
                  ))}
                </fieldset>
              ))}
              {items.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Nicio instrucțiune nu se potrivește.
                </p>
              )}
            </>
          )}
        </div>
      </FormDialogContent>
    </ResponsiveFormDialog>
  );
}

function CopyInstructionsDialog({
  domain,
  clientId,
  position,
  open,
  onClose,
  onCopied,
}: {
  domain: InstructionDomain;
  clientId: string;
  position: JobPosition;
  open: boolean;
  onClose: () => void;
  onCopied: () => Promise<unknown>;
}) {
  const { request, key } = useApi();
  const savedToast = useSavedToast();
  const words = domainCopy[domain];
  const testId = (suffix: string) => `${words.testId}-${suffix}`;
  const positions = useListJobPositions(clientId, {
    request,
    query: { queryKey: key(getListJobPositionsQueryKey(clientId)), enabled: open },
  });
  const copy = useCopyPositionInstructions({ request });
  const [source, setSource] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sources = (positions.data?.items ?? []).filter(
    (candidate) => candidate.id !== position.id && instructionCountOf(candidate, domain) > 0
  );

  async function copyModules() {
    setError(null);
    try {
      const result = await copy.mutateAsync({
        clientId,
        jobPositionId: position.id,
        data: { domain, fromJobPositionId: source },
      });
      await onCopied();
      savedToast(`Postul aplică acum ${moduleCountLabel(result.items.length).toLowerCase()}.`);
      onClose();
    } catch (cause) {
      setError(
        failureMessage(
          cause,
          'Nu am putut copia instrucțiunile. Verifică conexiunea și încearcă din nou.'
        )
      );
    }
  }

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && !copy.isPending && onClose()}>
      <DialogContent data-testid={testId('copy-dialog')} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{words.copyTitle}</DialogTitle>
          <DialogDescription>{words.copyDescription}</DialogDescription>
        </DialogHeader>
        <div className="mt-4 grid gap-4">
          {error && <Notice variant="destructive">{error}</Notice>}
          {positions.isSuccess && sources.length === 0 ? (
            <Notice variant="info" data-testid={testId('copy-empty')}>
              {words.copyEmpty}
            </Notice>
          ) : (
            <Field id={testId('copy-source')} label="Postul de la care copiezi" mark="required">
              <NativeSelect
                id={testId('copy-source')}
                data-testid={testId('copy-source')}
                value={source}
                disabled={copy.isPending || positions.isPending}
                onChange={(event) => setSource(event.target.value)}
              >
                <NativeSelectOption value="">Alege un post…</NativeSelectOption>
                {sources.map((candidate) => (
                  <NativeSelectOption key={candidate.id} value={candidate.id}>
                    {`${candidate.name} (${moduleCountLabel(instructionCountOf(candidate, domain)).toLowerCase()})`}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
        </div>
        <DialogFooter className="mt-4">
          <Button variant="ghost" disabled={copy.isPending} onClick={onClose}>
            Renunță
          </Button>
          <Button
            data-testid={testId('copy-confirm')}
            disabled={!source || copy.isPending}
            onClick={() => void copyModules()}
          >
            {copy.isPending ? 'Se copiază…' : 'Copiază'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
