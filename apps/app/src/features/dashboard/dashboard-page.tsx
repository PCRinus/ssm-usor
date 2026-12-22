import { countNoun, countOf, type DashboardSummary } from '@ssm-usor/contracts';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { cn } from '@ssm-usor/ui/lib/utils';
import {
  Calendar,
  Check,
  ClipboardCheck,
  Clock,
  FileCheck,
  FileExclamationPoint,
  Landmark,
  PenLine,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import { useState } from 'react';

import { getGetDashboardSummaryQueryKey, useGetDashboardSummary } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { HelpLink } from '@/components/help-link';
import { LoadFailed } from '@/components/load-failed';
import { Masked } from '@/components/replay';
import { useMe } from '@/features/account/use-me';
import { useBehindSummary } from '@/features/legislation/use-behind-summary';
import { dueText } from '@/features/work-accidents/work-accident-format';
import { stepTitles } from '@/features/work-accidents/work-accident-labels';

import {
  firstNameOf,
  formatDueDay,
  formatToday,
  greetingAt,
  itmReportDetail,
  summaryLine,
  waitingSince,
} from './dashboard-format';
import { DashboardItem } from './dashboard-item';
import { dashboardLinks } from './dashboard-links';
import { cardClass, type CardItem, headingClass, ItemsCard } from './dashboard-section';
import { PortfolioCard } from './portfolio-card';
import { TrainingRow } from './training-row';

const autoFitGrid = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))]';

export function DashboardPage() {
  const { request, ready, key } = useApi();
  const me = useMe();
  const summary = useGetDashboardSummary({
    request,
    query: {
      queryKey: key(getGetDashboardSummaryQueryKey()),
      enabled: ready,
    },
  });
  const [now] = useState(() => new Date());
  const name = firstNameOf(me.data?.profile?.fullName);
  const data = summary.data;

  return (
    <div data-testid="dashboard-page" className="flex flex-col gap-6 sm:gap-8">
      <header className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
            <HelpLink topic="dashboard.ce-ai-de-facut" label="Ajutor: Dashboard" />
          </div>
          {data ? (
            <p
              data-testid="dashboard-greeting"
              className="text-[15px] leading-snug text-dashboard-quiet sm:text-base"
            >
              {greetingAt(now)}
              {name && (
                <>
                  , <Masked>{name}</Masked>
                </>
              )}
              {`. ${summaryLine(todoTotal(data), data.trainings.ssm.overdue + data.trainings.su.overdue)}`}
            </p>
          ) : (
            summary.isPending && <Skeleton className="h-6 w-full max-w-[560px]" />
          )}
        </div>
        <span
          data-testid="dashboard-today"
          className="text-[13px] text-muted-foreground sm:text-sm"
        >
          {formatToday(now)}
        </span>
      </header>
      {summary.isError ? (
        <LoadFailed
          testId="dashboard-error"
          error={summary.error}
          busy={summary.isFetching}
          onRetry={() => void summary.refetch()}
        >
          Nu am putut încărca cifrele dashboardului.
        </LoadFailed>
      ) : data ? (
        <DashboardSections data={data} now={now} />
      ) : (
        <DashboardSkeleton />
      )}
    </div>
  );
}

const withCount = (items: CardItem[]) => items.filter((item) => item.count > 0);

const shownAccidents = 3;

const todoTotal = (data: DashboardSummary) =>
  data.todo.mySignatures +
  data.todo.draftsToIssue +
  data.todo.clientsMissingData +
  data.todo.documentsBehind +
  data.todo.workAccidents.length +
  (data.todo.itmReport ? 1 : 0);

function DashboardSections({ data, now }: { data: DashboardSummary; now: Date }) {
  const { todo, trainings, nextDue, portfolio, contracts } = data;
  const total = todoTotal(data);
  const behindCounts = useBehindSummary().data?.counts;
  const suOnly = Boolean(
    behindCounts && behindCounts.occupational_safety === 0 && behindCounts.fire_safety > 0
  );
  const tiles = withCount([
    {
      icon: PenLine,
      count: todo.mySignatures,
      label: countNoun(todo.mySignatures, 'semnătură de dat', 'semnături de dat'),
      detail: 'Le semnezi pe pagina Semnături',
      target: dashboardLinks.signatures(),
      testId: 'dashboard-todo-signatures',
    },
    {
      icon: FileCheck,
      count: todo.draftsToIssue,
      label: countNoun(todo.draftsToIssue, 'document de emis', 'documente de emis'),
      detail: 'Ciorne complete, neemise',
      target: dashboardLinks.draftsToIssue(),
      testId: 'dashboard-todo-drafts',
    },
    {
      icon: FileExclamationPoint,
      count: todo.clientsMissingData,
      label: countNoun(todo.clientsMissingData, 'client cu date lipsă', 'clienți cu date lipsă'),
      detail: 'Fără date de bază, documentele nu se pot genera',
      alert: true,
      target: dashboardLinks.clientsMissingData(),
      testId: 'dashboard-todo-missing-data',
    },
    {
      icon: RefreshCw,
      count: todo.documentsBehind,
      label: countNoun(todo.documentsBehind, 'document de actualizat', 'documente de actualizat'),
      detail: 'Șablonul sau instrucțiunile s-au schimbat după emitere',
      target: dashboardLinks.documentsBehind(suOnly),
      testId: 'dashboard-documents-behind',
    },
  ]);
  const waiting = withCount([
    {
      icon: Clock,
      count: todo.employeeSignatures.pending,
      label: countNoun(todo.employeeSignatures.pending, 'semnătură', 'semnături'),
      detail: todo.employeeSignatures.oldestIssuedAt
        ? waitingSince(todo.employeeSignatures.oldestIssuedAt, now)
        : undefined,
      target: dashboardLinks.employeeSignaturesPending(),
      testId: 'dashboard-waiting-signatures',
    },
    {
      icon: ClipboardCheck,
      count: todo.testsPending,
      label: countNoun(todo.testsPending, 'test de susținut', 'teste de susținut'),
      detail: 'După instruirea la angajare',
      target: dashboardLinks.testsPending(),
      testId: 'dashboard-waiting-tests',
    },
  ]);
  const contractItems = withCount([
    {
      icon: FileCheck,
      count: contracts?.receivedToConfirm ?? 0,
      label: countNoun(
        contracts?.receivedToConfirm ?? 0,
        'exemplar semnat de confirmat',
        'exemplare semnate de confirmat'
      ),
      detail: 'Primite de la clienți',
      target: dashboardLinks.clients(),
      testId: 'dashboard-contracts-received',
    },
    {
      icon: Calendar,
      count: contracts?.endingWithin60Days ?? 0,
      label: countNoun(contracts?.endingWithin60Days ?? 0, 'contract expiră', 'contracte expiră'),
      detail: 'În următoarele 60 de zile',
      target: dashboardLinks.contractsEnding(),
      testId: 'dashboard-contracts-ending',
    },
  ]);
  const bottomCards = 1 + (waiting.length > 0 ? 1 : 0) + (contractItems.length > 0 ? 1 : 0);
  const accidentTiles = todo.workAccidents.slice(0, shownAccidents);
  const moreAccidents = todo.workAccidents.length - accidentTiles.length;

  return (
    <>
      <section
        aria-labelledby="dashboard-todo"
        data-testid="dashboard-todo"
        className="rounded-[20px] border border-dashboard-panel-border bg-dashboard-panel p-3.5 sm:p-4"
      >
        <div className="flex items-baseline justify-between gap-3 px-0.5 pb-2.5 sm:px-1 sm:pb-3">
          <h2 id="dashboard-todo" className={headingClass}>
            Ce ai de făcut
          </h2>
          {total > 0 && (
            <span
              data-testid="dashboard-todo-total"
              className="text-[13px] font-medium text-success-foreground tabular-nums sm:text-sm"
            >
              {total} în total
            </span>
          )}
        </div>
        {total > 0 ? (
          <div className={cn(autoFitGrid, 'gap-2.5 sm:gap-3')}>
            {accidentTiles.map((accident) => (
              <DashboardItem
                key={accident.caseId}
                icon={TriangleAlert}
                tone={accident.overdue ? 'red' : 'amber'}
                surface="tile"
                label={stepTitles[accident.step]}
                detail={
                  <>
                    <Masked>{accident.clientName}</Masked>
                    {' · '}
                    {accident.overdue ? 'termen depășit' : 'azi'}, {dueText(accident)}
                  </>
                }
                target={dashboardLinks.workAccident(accident.clientId, accident.caseId)}
                testId="dashboard-todo-work-accident"
              />
            ))}
            {moreAccidents > 0 && (
              <DashboardItem
                icon={TriangleAlert}
                tone={
                  todo.workAccidents.slice(shownAccidents).some(({ overdue }) => overdue)
                    ? 'red'
                    : 'amber'
                }
                surface="tile"
                count={moreAccidents}
                label={countNoun(moreAccidents, 'alt dosar de accident', 'alte dosare de accident')}
                detail="Cu termen azi sau depășit"
                target={dashboardLinks.clients()}
                testId="dashboard-todo-work-accidents-more"
              />
            )}
            {todo.itmReport && (
              <DashboardItem
                icon={Landmark}
                tone={todo.itmReport.overdue ? 'red' : 'amber'}
                surface="tile"
                label="Raportul semestrial pentru ITM"
                detail={itmReportDetail(todo.itmReport)}
                target={dashboardLinks.itmReport(todo.itmReport.semester)}
                testId="dashboard-todo-itm-report"
              />
            )}
            {tiles.map((tile) => (
              <DashboardItem
                key={tile.testId}
                tone={tile.alert ? 'red' : 'lime'}
                surface="tile"
                {...tile}
              />
            ))}
          </div>
        ) : (
          <DashboardItem
            icon={Check}
            tone="lime"
            surface="tile"
            label="Totul e la zi"
            detail={
              nextDue
                ? `Următoarea instruire scadentă: ${formatDueDay(nextDue.on)}, pentru ${countOf(nextDue.employees, 'lucrător', 'lucrători')}`
                : undefined
            }
            className="border-dashed"
            testId="dashboard-todo-done"
          />
        )}
      </section>

      <section aria-labelledby="dashboard-clients" className="flex flex-col gap-2.5 sm:gap-3.5">
        <h2 id="dashboard-clients" className={cn(headingClass, 'px-0.5 sm:px-1')}>
          Situația clienților
        </h2>
        <div className={cn(cardClass, '@container px-4 py-0.5 sm:px-6')}>
          <TrainingRow domain="ssm" counts={trainings.ssm} />
          <div className="border-t border-muted">
            <TrainingRow domain="su" counts={trainings.su} />
          </div>
        </div>
      </section>

      <div className={cn(autoFitGrid, 'items-start gap-4')}>
        {waiting.length > 0 && (
          <ItemsCard id="dashboard-waiting" title="Așteptăm de la lucrători" items={waiting} />
        )}
        <PortfolioCard portfolio={portfolio} alone={bottomCards === 1} />
        {contractItems.length > 0 && (
          <ItemsCard id="dashboard-contracts" title="Contracte" items={contractItems} />
        )}
      </div>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div
      data-testid="dashboard-loading"
      role="status"
      aria-label="Se încarcă dashboardul"
      className="flex flex-col gap-6 sm:gap-8"
    >
      <div className="rounded-[20px] border border-dashboard-panel-border bg-dashboard-panel p-3.5 sm:p-4">
        <Skeleton className="mx-0.5 mb-2.5 h-6 w-36 bg-card/70 sm:mx-1 sm:mb-3" />
        <div className={cn(autoFitGrid, 'gap-2.5 sm:gap-3')}>
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-[72px] rounded-2xl bg-card/70 sm:h-[76px]" />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2.5 sm:gap-3.5">
        <Skeleton className="mx-0.5 h-6 w-44 sm:mx-1" />
        <Skeleton className={cn(cardClass, 'h-[330px] bg-card md:h-[168px]')} />
      </div>
      <div className={cn(autoFitGrid, 'items-start gap-4')}>
        {[0, 1].map((index) => (
          <Skeleton key={index} className={cn(cardClass, 'h-[236px]')} />
        ))}
      </div>
    </div>
  );
}
