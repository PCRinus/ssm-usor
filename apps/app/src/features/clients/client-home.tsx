import { formatCui } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { cn } from '@ssm-usor/ui/lib/utils';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import {
  Archive,
  ArchiveRestore,
  CalendarClock,
  ChevronRight,
  CircleCheck,
  FilePlus2,
  FileSignature,
  type LucideIcon,
  MapPinned,
  Pencil,
  PenLine,
  RefreshCw,
  Sparkles,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';

import {
  type ClientOverviewResponseOverview as ClientOverview,
  getGetClientOverviewQueryKey,
  useGetClientOverview,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { openedHere } from '@/app/opener';
import { BackLink } from '@/components/back-link';
import { whiteBlock } from '@/components/page-spacing';
import { useMe } from '@/features/account/use-me';
import { libraryDay } from '@/features/imports/library/library-model';

import { type ClientArchiveChange, ClientArchiveDialog } from './client-archive-dialog';
import { ClientDeleteDialog, type ClientToDelete } from './client-delete-dialog';
import {
  isNewClient,
  newClientRowStates,
  type RowState,
  rowStates,
  type TodoRow,
  todoRows,
  type TodoTarget,
} from './client-home-model';
import {
  type ClientSectionGroup,
  clientSectionGroups,
  clientSectionPages,
  type ClientSectionRow,
  visibleRows,
  workplacesAnchor,
} from './client-sections';
import { HeaderFact, RecordHeader } from './record-header';

const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');

export function ClientHome() {
  const { client, canDelete } = clientRoute.useLoaderData();
  const me = useMe();
  const isOwner = me.data?.membership?.role === 'owner';
  const [archiveChange, setArchiveChange] = useState<ClientArchiveChange | null>(null);
  const [deleting, setDeleting] = useState<ClientToDelete | null>(null);
  const navigate = useNavigate();
  const { request, ready, key } = useApi();
  // Every visit asks again: a change made in a section must not leave its row behind here.
  const overviewQuery = useGetClientOverview(client.id, {
    request,
    query: {
      queryKey: key(getGetClientOverviewQueryKey(client.id)),
      enabled: ready,
      staleTime: 0,
    },
  });
  const overview = overviewQuery.data?.overview;
  const archived = client.archivedAt !== null;
  const isNew = overview !== undefined && !archived && isNewClient(overview);
  const states = overview
    ? isNew
      ? newClientRowStates(overview)
      : rowStates(overview)
    : undefined;

  return (
    <div
      data-testid="client-page"
      data-section="home"
      data-state={overview ? 'ready' : overviewQuery.isError ? 'failed' : 'loading'}
    >
      <div className="mb-8 space-y-5">
        <RecordHeader
          back={<BackLink to="/clienti" label="Înapoi la clienți" />}
          title={client.legalName}
          facts={
            <>
              <HeaderFact label="CUI">
                <span className="tabular-nums">{formatCui(client.cui, client.vatPayer)}</span>
              </HeaderFact>
              <HeaderFact label="Lucrători">
                <span className="tabular-nums" data-testid="client-employee-count">
                  {client.currentEmployeeCount}
                </span>
              </HeaderFact>
            </>
          }
          actionsWidth="wide"
          actions={
            !archived && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="client-import"
                  onClick={() =>
                    void navigate({
                      to: '/clienti/$clientId/import',
                      params: { clientId: client.id },
                      state: openedHere,
                    })
                  }
                >
                  <Sparkles aria-hidden="true" />
                  Importă cu AI
                </Button>
                {isOwner && (
                  <Button
                    variant="destructive-soft"
                    size="sm"
                    data-testid="client-archive"
                    onClick={() => setArchiveChange({ client, action: 'archive' })}
                  >
                    <Archive aria-hidden="true" />
                    Arhivează…
                  </Button>
                )}
              </>
            )
          }
        />
        {archived && (
          <Notice
            variant="warning"
            data-testid="client-archived-banner"
            title="Client arhivat"
            action={
              (isOwner || canDelete) && (
                <div className="flex flex-wrap gap-2">
                  {isOwner && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-warning-border bg-card"
                      data-testid="client-restore"
                      onClick={() => setArchiveChange({ client, action: 'restore' })}
                    >
                      <ArchiveRestore aria-hidden="true" />
                      Reactivează…
                    </Button>
                  )}
                  {canDelete && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-destructive/40 bg-card text-destructive hover:bg-destructive/10 hover:text-destructive"
                      data-testid="client-delete"
                      onClick={() => setDeleting(client)}
                    >
                      <Trash2 aria-hidden="true" />
                      Șterge definitiv…
                    </Button>
                  )}
                </div>
              )
            }
          >
            Datele și documentele lui pot fi consultate și descărcate, dar nu modificate.
            {!isOwner && ' Un admin al organizației îl poate reactiva.'}
          </Notice>
        )}
      </div>
      <div className="grid gap-10">
        {!archived &&
          (isNew ? (
            <FirstSteps clientId={client.id} />
          ) : (
            <TodoSection
              clientId={client.id}
              overview={overview}
              pending={overviewQuery.isPending}
              failed={overviewQuery.isError}
              onRetry={() => void overviewQuery.refetch()}
            />
          ))}
        <SectionDirectory clientId={client.id} isOwner={isOwner} states={states} />
      </div>
      <ClientArchiveDialog change={archiveChange} onClose={() => setArchiveChange(null)} />
      <ClientDeleteDialog
        client={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => navigate({ to: '/clienti', search: { status: 'archived' } })}
      />
    </div>
  );
}

function HomeSection({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      data-testid={testId}
      className="grid min-w-0 content-start gap-3"
    >
      <h2 id={headingId} className="text-lg leading-snug font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const todoIcons: Record<string, LucideIcon> = {
  import: Sparkles,
  'fire-checks': TriangleAlert,
  'to-train': TriangleAlert,
  'training-due': CalendarClock,
  'missing-ssm': Pencil,
  'missing-su': Pencil,
  'behind-ssm': RefreshCw,
  'behind-su': RefreshCw,
  'risk-zones': MapPinned,
  'contract-ending': FileSignature,
  signatures: PenLine,
};

const toneText = {
  late: 'font-semibold text-destructive-foreground',
  todo: 'font-semibold text-warning-foreground',
  plain: 'font-semibold',
} as const;

const toneIcon = {
  late: 'bg-destructive-soft text-destructive',
  todo: 'bg-warning text-warning-foreground',
  plain: 'bg-secondary text-section-tab-foreground',
} as const;

function TodoSection({
  clientId,
  overview,
  pending,
  failed,
  onRetry,
}: {
  clientId: string;
  overview: ClientOverview | undefined;
  pending: boolean;
  failed: boolean;
  onRetry: () => void;
}) {
  if (failed) {
    return (
      <HomeSection title="Ce e de făcut" testId="client-todo">
        <div
          className={cn(whiteBlock, 'flex flex-wrap items-center gap-3 px-4 py-3 sm:px-6')}
          data-testid="client-todo-failed"
        >
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            Nu am putut verifica ce e de făcut pentru acest client.
          </p>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            <RefreshCw aria-hidden="true" />
            Încearcă din nou
          </Button>
        </div>
      </HomeSection>
    );
  }
  if (pending || !overview) {
    return (
      <HomeSection title="Ce e de făcut" testId="client-todo">
        <div className={cn(whiteBlock, 'grid gap-4 px-4 py-4 sm:px-6')} aria-busy="true">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-6 w-1/2" />
        </div>
      </HomeSection>
    );
  }
  const rows = todoRows(overview, libraryDay);
  return (
    <HomeSection title="Ce e de făcut" testId="client-todo">
      {rows.length === 0 ? (
        <p
          className={cn(whiteBlock, 'flex items-center gap-3 px-4 py-4 text-sm sm:px-6')}
          data-testid="client-todo-none"
        >
          <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-success-foreground" />
          Nimic urgent pentru acest client.
        </p>
      ) : (
        <ul className={cn(whiteBlock, 'px-4 sm:px-6')}>
          {rows.map((row) => (
            <TodoLine key={row.key} clientId={clientId} row={row} />
          ))}
        </ul>
      )}
    </HomeSection>
  );
}

function TodoLine({ clientId, row }: { clientId: string; row: TodoRow }) {
  const Icon = todoIcons[row.key] ?? TriangleAlert;
  const main = row.target.kind === 'import';
  return (
    <li
      data-testid="client-todo-row"
      data-key={row.key}
      data-tone={row.tone}
      className="grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t border-row-rule py-3.5 first:border-t-0 sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:gap-x-4"
    >
      <span
        aria-hidden="true"
        className={cn('grid size-8 place-items-center rounded-full', toneIcon[row.tone])}
      >
        <Icon className="size-4" />
      </span>
      <p className="text-sm leading-snug">
        {row.before}
        <span className={toneText[row.tone]}>{row.strong}</span>
        {row.after}
      </p>
      <Button
        asChild
        size="sm"
        variant={main ? 'default' : 'secondary'}
        className="col-start-2 justify-self-start sm:col-start-3 sm:justify-self-end"
      >
        <TodoLink clientId={clientId} target={row.target} testId="client-todo-action">
          {row.action}
        </TodoLink>
      </Button>
    </li>
  );
}

function TodoLink({
  clientId,
  target,
  testId,
  children,
  ...props
}: {
  clientId: string;
  target: TodoTarget;
  testId: string;
  children: ReactNode;
  className?: string;
}) {
  const common = { 'data-testid': testId, state: openedHere, ...props };
  const params = { clientId };
  switch (target.kind) {
    case 'import':
      return (
        <Link to="/clienti/import/$importId" params={{ importId: target.importId }} {...common}>
          {children}
        </Link>
      );
    case 'workers':
      return (
        <Link
          to="/clienti/$clientId/angajati"
          params={params}
          search={{ attention: [target.attention] }}
          {...common}
        >
          {children}
        </Link>
      );
    case 'documents':
      return (
        <Link
          to="/clienti/$clientId/documente-ssm"
          params={params}
          search={target.focus ? { focus: target.focus } : undefined}
          {...common}
        >
          {children}
        </Link>
      );
    case 'fireSafetyDocuments':
      return (
        <Link
          to="/clienti/$clientId/documente-su"
          params={params}
          search={target.focus ? { focus: target.focus } : undefined}
          {...common}
        >
          {children}
        </Link>
      );
    case 'positions':
      return (
        <Link to="/clienti/$clientId/posturi" params={params} hash={target.hash} {...common}>
          {children}
        </Link>
      );
    default: {
      const page = (
        {
          fireSafetyMeans: 'fireSafetyMeans',
          portal: 'portal',
          contract: 'contract',
        } as const
      )[target.kind];
      return (
        <Link to={clientSectionPages[page].to} params={params} {...common}>
          {children}
        </Link>
      );
    }
  }
}

const firstSteps = [
  {
    key: 'company',
    page: 'details',
    title: 'Firmă, reprezentant și contacte',
    text: 'CUI-ul aduce datele de la ANAF; adaugi reprezentantul și persoanele de contact.',
  },
  {
    key: 'workplaces',
    page: 'details',
    hash: workplacesAnchor,
    title: 'Puncte de lucru',
    text: 'Sediul și fiecare loc unde se lucrează, cu datele pentru SU.',
  },
  {
    key: 'positions',
    page: 'positions',
    title: 'Posturi și riscuri',
    text: 'Posturile clientului, cu riscurile și echipamentul fiecăruia.',
  },
  {
    key: 'workers',
    page: 'workers',
    title: 'Lucrători',
    text: 'Fiecare lucrător, pe postul și la punctul lui de lucru.',
  },
] as const;

function FirstSteps({ clientId }: { clientId: string }) {
  return (
    <HomeSection title="Primii pași" testId="client-first-steps">
      <p className="-mt-1 max-w-[68ch] text-sm text-muted-foreground">
        Clientul e adăugat. Completează datele în ordinea de mai jos. Ai documentația lui veche?
        Importă-o cu AI, din butonul de sus.
      </p>
      <ol className={cn(whiteBlock, 'px-4 sm:px-6')}>
        {firstSteps.map((step, index) => (
          <FirstStep
            key={step.key}
            marker={<span className="text-sm font-semibold tabular-nums">{index + 1}</span>}
            title={
              <Link
                to={clientSectionPages[step.page].to}
                params={{ clientId }}
                hash={'hash' in step ? step.hash : undefined}
                state={openedHere}
                className="underline-offset-4 hover:underline"
              >
                {step.title}
              </Link>
            }
            text={step.text}
            action={
              index === 0 && (
                <Button asChild size="sm" className="max-sm:w-full">
                  <Link
                    to="/clienti/$clientId/detalii"
                    params={{ clientId }}
                    state={openedHere}
                    data-testid="client-first-step-action"
                  >
                    Completează datele firmei
                  </Link>
                </Button>
              )
            }
          />
        ))}
        <FirstStep
          marker={<FilePlus2 aria-hidden="true" className="size-4" />}
          title={
            <Link
              to="/clienti/$clientId/documente-ssm"
              params={{ clientId }}
              state={openedHere}
              className="underline-offset-4 hover:underline"
            >
              Generează documentația
            </Link>
          }
          text="Din datele de mai sus se generează documentația SSM și SU."
        />
      </ol>
    </HomeSection>
  );
}

function FirstStep({
  marker,
  title,
  text,
  action,
}: {
  marker: ReactNode;
  title: ReactNode;
  text: string;
  action?: ReactNode;
}) {
  return (
    <li
      data-testid="client-first-step"
      className="grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3 border-t border-row-rule py-4 first:border-t-0 sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:gap-x-4"
    >
      <span className="grid size-8 place-items-center self-start rounded-full bg-secondary text-section-tab-foreground sm:self-center">
        {marker}
      </span>
      <div className="grid min-w-0 gap-0.5">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
      {action && <div className="col-start-2 sm:col-start-3">{action}</div>}
    </li>
  );
}

function SectionDirectory({
  clientId,
  isOwner,
  states,
}: {
  clientId: string;
  isOwner: boolean;
  states: Record<string, RowState> | undefined;
}) {
  return (
    <div className="@container">
      <div className="grid gap-10 @4xl:grid-cols-3 @4xl:gap-8">
        {clientSectionGroups.map((group) => (
          <SectionGroup
            key={group.title}
            clientId={clientId}
            group={group}
            isOwner={isOwner}
            states={states}
          />
        ))}
      </div>
    </div>
  );
}

function SectionGroup({
  clientId,
  group,
  isOwner,
  states,
}: {
  clientId: string;
  group: ClientSectionGroup;
  isOwner: boolean;
  states: Record<string, RowState> | undefined;
}) {
  return (
    <HomeSection title={group.title} testId="client-section-group">
      <ul className={cn(whiteBlock, 'self-start overflow-clip px-2 py-1')}>
        {visibleRows(group.rows, isOwner).map((row) => (
          <SectionLine key={row.key} clientId={clientId} row={row} state={states?.[row.key]} />
        ))}
      </ul>
    </HomeSection>
  );
}

const stateText = {
  done: 'text-success-foreground',
  todo: 'text-warning-foreground',
  late: 'font-medium text-destructive-foreground',
  fact: 'text-muted-foreground',
  blank: 'text-muted-foreground',
} as const;

const stateDot = {
  todo: 'bg-warning-border',
  late: 'bg-destructive',
  blank: 'bg-input',
} as const;

function SectionLine({
  clientId,
  row,
  state,
}: {
  clientId: string;
  row: ClientSectionRow;
  state: RowState | undefined;
}) {
  const Icon = row.icon;
  const labelId = useId();
  const stateId = useId();
  return (
    <li className="border-t border-row-rule first:border-t-0">
      <Link
        aria-labelledby={labelId}
        aria-describedby={stateId}
        to={clientSectionPages[row.page].to}
        params={{ clientId }}
        hash={row.hash}
        state={openedHere}
        data-testid="client-section"
        data-key={row.key}
        className="flex min-h-16 items-center gap-3 rounded-md px-3 py-3 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span
          aria-hidden="true"
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-full',
            state?.tone === 'late'
              ? 'bg-destructive-soft text-destructive'
              : 'bg-secondary text-section-tab-foreground'
          )}
        >
          <Icon className="size-4" />
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span id={labelId} className="text-sm font-medium">
            {row.label}
          </span>
          {state ? (
            <span
              id={stateId}
              data-testid="client-section-state"
              data-tone={state.tone}
              className={cn(
                'flex min-w-0 items-start gap-1.5 text-[0.8125rem]',
                stateText[state.tone]
              )}
            >
              {state.tone === 'done' ? (
                <CircleCheck aria-hidden="true" className="mt-[0.17rem] size-3.5 shrink-0" />
              ) : (
                state.tone in stateDot && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-[0.42rem] size-1.5 shrink-0 rounded-full',
                      stateDot[state.tone as keyof typeof stateDot]
                    )}
                  />
                )
              )}
              <span className="min-w-0">{state.text}</span>
            </span>
          ) : (
            <span id={stateId} className="truncate text-[0.8125rem] text-muted-foreground">
              {row.description}
            </span>
          )}
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}
