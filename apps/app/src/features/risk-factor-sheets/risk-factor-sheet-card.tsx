import {
  countOf,
  type RiskSheetResponse,
  riskSheetSections,
  unansweredWorkplaceRiskSheetQuestions,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';

import { getListWorkplacesQueryKey, useListWorkplaces } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { openedHere } from '@/app/opener';
import { HelpLink } from '@/components/help-link';
import { LoadFailed } from '@/components/load-failed';
import { SectionCard } from '@/components/section-card';
import { TodoLine } from '@/components/todo-line';
import { SheetAction } from '@/features/clients/details/sheet-action';
import { SummaryList, SummaryNote, SummaryRow } from '@/features/clients/details/summary-list';
import { WorkplaceDialog } from '@/features/clients/workplace-dialog';
import { firstMissingRiskSheetField, type Workplace } from '@/features/clients/workplace-schema';
import { DecisionBadge } from '@/features/job-positions/decision-badge';
import type { JobPosition } from '@/features/job-positions/job-position-schema';

import { type AnswerDialogOpen, RiskSheetAnswerDialog, SuggestionLine } from './risk-sheet-dialogs';
import { riskSheetGroups } from './risk-sheet-questions';
import { riskSheetGroupSummary, workplaceSheetSummary } from './risk-sheet-summary';
import { isChoiceEmpty, noWorkChoice, useCopyablePosts, type WorkChoice } from './risk-sheet-work';
import { RiskSheetWorkDialog, WorkChoiceFields } from './risk-sheet-work-dialog';
import { useRiskSheet } from './use-risk-sheet';

const mobileOf = (workplace: Workplace) => workplace.kind === 'mobile_site';

function badgeText(data: RiskSheetResponse, postGaps: number, workplaceGaps: number) {
  if (data.riskSheet.updatedAt === null) return 'De completat';
  if (postGaps > 0) return `${countOf(postGaps, 'răspuns', 'răspunsuri')} lipsă`;
  if (workplaceGaps > 0) return 'Lipsește punctul de lucru';
  if (data.suggestions.length > 0) {
    return countOf(data.suggestions.length, 'sugestie', 'sugestii');
  }
  return 'Completă';
}

export function RiskFactorSheetCard({
  id,
  clientId,
  position,
  readOnly,
  primary,
}: {
  id: string;
  clientId: string;
  position: JobPosition;
  readOnly: boolean;
  primary: boolean;
}) {
  const { request, key, ready } = useApi();
  const state = useRiskSheet(clientId, position.id);
  const workplaceList = useListWorkplaces(clientId, {
    request,
    query: { queryKey: key(getListWorkplacesQueryKey(clientId)), enabled: ready },
  });
  const posts = useCopyablePosts(clientId, position.id);
  const [choice, setChoice] = useState<WorkChoice>(noWorkChoice);
  const [manual, setManual] = useState(false);
  const [working, setWorking] = useState<WorkChoice | null>(null);
  const [answering, setAnswering] = useState<AnswerDialogOpen>(null);
  const [editingWorkplace, setEditingWorkplace] = useState<Workplace | null>(null);

  const data = state.sheet.data;
  const workplaces = data
    ? data.workplaceIds.flatMap(
        (workplaceId) =>
          workplaceList.data?.items.filter((workplace) => workplace.id === workplaceId) ?? []
      )
    : [];
  // Without a workplace where activity takes place, the sheet has no building to describe.
  const nowhere = data !== undefined && data.workplaceIds.length === 0;
  const workplaceGaps = nowhere
    ? 1
    : workplaces.reduce(
        (total, workplace) =>
          total +
          unansweredWorkplaceRiskSheetQuestions(workplace, { mobile: mobileOf(workplace) }).length,
        0
      );
  const postGaps = data?.riskSheet.unanswered.length ?? 0;
  const workplacesKnown =
    data !== undefined && (data.workplaceIds.length === 0 || workplaceList.isSuccess);
  const started = data !== undefined && (data.riskSheet.updatedAt !== null || manual);
  const complete = data !== undefined && started && postGaps + workplaceGaps === 0;

  return (
    <SectionCard
      id={id}
      help="medicina-muncii.sectiunea"
      longTitle
      data-testid="risk-sheet-card"
      title={
        <span>
          Fișa pentru medicina muncii
          {data && (workplacesKnown || data.riskSheet.updatedAt === null) && (
            <DecisionBadge
              className="ml-3 align-middle"
              decision={complete && data.suggestions.length === 0 ? true : null}
              readOnly={readOnly}
              data-testid="risk-sheet-state"
            >
              {badgeText(data, postGaps, workplaceGaps)}
            </DecisionBadge>
          )}
        </span>
      }
      action={
        started &&
        !readOnly && (
          <Button
            variant="secondary"
            size="sm"
            data-testid="risk-sheet-refill"
            onClick={() => setWorking(noWorkChoice)}
          >
            Completează din nou…
          </Button>
        )
      }
    >
      {state.failure && (
        <Notice variant="destructive" data-testid="risk-sheet-error">
          {state.failure}
        </Notice>
      )}
      {state.sheet.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : state.sheet.isError || !data ? (
        <LoadFailed
          error={state.sheet.error}
          busy={state.sheet.isFetching}
          onRetry={() => void state.sheet.refetch()}
        >
          Nu am putut încărca fișa pentru medicina muncii a acestui post.
        </LoadFailed>
      ) : !started ? (
        readOnly ? (
          <p className="text-sm text-muted-foreground" data-testid="risk-sheet-empty">
            Fișa nu a fost completată. Clientul este arhivat, așa că nu se mai completează.
          </p>
        ) : (
          <div className="grid gap-5" data-testid="risk-sheet-empty">
            <p className="text-sm">
              Ce face lucrătorul pe acest post? Bifează tot ce se potrivește.
              <HelpLink
                topic="medicina-muncii.felul-muncii"
                label="Ajutor: Ce face lucrătorul"
                className="ml-1"
              />
            </p>
            <WorkChoiceFields
              choice={{ ...choice, posts: [] }}
              posts={[]}
              disabled={false}
              described
              onChange={setChoice}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant={primary ? 'default' : 'secondary'}
                size="sm"
                data-testid="risk-sheet-see-answers"
                disabled={isChoiceEmpty(choice)}
                onClick={() => setWorking(choice)}
              >
                Vezi răspunsurile
              </Button>
              {posts.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="risk-sheet-copy"
                  onClick={() => setWorking(noWorkChoice)}
                >
                  Copiază de la alt post
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                data-testid="risk-sheet-manual"
                onClick={() => setManual(true)}
              >
                Răspunde la toate întrebările
              </Button>
            </div>
          </div>
        )
      ) : (
        <div className="grid gap-4">
          {postGaps > 0 && !readOnly && data.riskSheet.updatedAt !== null && (
            <TodoLine
              data-testid="risk-sheet-todo"
              action={
                <Button
                  variant={primary ? 'default' : 'secondary'}
                  size="sm"
                  data-testid="risk-sheet-answer-missing"
                  onClick={() => setAnswering({ kind: 'client' })}
                >
                  {postGaps === 1 ? 'Răspunde' : `Răspunde la cele ${postGaps}`}
                </Button>
              }
            >
              {`Documentul 14 așteaptă ${postGaps === 1 ? 'un răspuns' : countOf(postGaps, 'răspuns', 'răspunsuri')}.`}
            </TodoLine>
          )}
          <SummaryList>
            {riskSheetGroups.map(({ key: group, title }) => {
              const { said, no, missing } = riskSheetGroupSummary(group, data.riskSheet.answers);
              const questions: readonly string[] = riskSheetSections[group];
              const offered = data.suggestions.filter((suggestion) =>
                questions.includes(suggestion.question)
              );
              return (
                <SummaryRow
                  key={group}
                  label={title}
                  testId={`risk-sheet-group-${group}`}
                  action={
                    !readOnly && (
                      <SheetAction
                        aria-label={`Modifică: ${title}`}
                        data-testid={`risk-sheet-edit-${group}`}
                        onClick={() => setAnswering({ kind: 'group', group })}
                      />
                    )
                  }
                >
                  {(said || no.length > 0 || missing.length > 0 || offered.length > 0) && (
                    <>
                      {said}
                      {no.length > 0 && <SummaryNote>Nu: {no.join(', ')}</SummaryNote>}
                      {missing.length > 0 && (
                        <SummaryNote className="font-medium text-warning-foreground">
                          De completat: {missing.join(', ')}
                        </SummaryNote>
                      )}
                      {!readOnly &&
                        offered.map((suggestion) => (
                          <SuggestionLine
                            key={suggestion.id}
                            suggestion={suggestion}
                            saved={data.riskSheet.answers}
                            pending={state.pending}
                            disabled={state.pending !== null}
                            onAccept={() => void state.accept(suggestion.id)}
                            onDismiss={() => void state.dismiss(suggestion.id)}
                          />
                        ))}
                    </>
                  )}
                </SummaryRow>
              );
            })}
            {!workplacesKnown && (
              <SummaryRow label="Punctul de lucru" testId="risk-sheet-workplace-status">
                {workplaceList.isError ? (
                  <LoadFailed
                    error={workplaceList.error}
                    busy={workplaceList.isFetching}
                    onRetry={() => void workplaceList.refetch()}
                  >
                    Nu am putut încărca punctele de lucru pe care le descrie fișa.
                  </LoadFailed>
                ) : (
                  <Skeleton className="h-5 w-56" />
                )}
              </SummaryRow>
            )}
            {nowhere && (
              <SummaryRow
                label="Punctul de lucru"
                help="medicina-muncii.punct-de-lucru"
                testId="risk-sheet-workplace-none"
                action={
                  !readOnly && (
                    <Button asChild variant="secondary" size="sm">
                      <Link
                        to="/clienti/$clientId/detalii"
                        params={{ clientId }}
                        search={{ focus: 'workplace-risk-sheet' }}
                        state={openedHere}
                      >
                        Adaugă punctul de lucru
                        <ArrowRight aria-hidden="true" />
                      </Link>
                    </Button>
                  )
                }
              >
                <SummaryNote className="font-medium text-warning-foreground">
                  De completat: clientul nu are niciun punct de lucru în care se desfășoară
                  activitate, așa că fișa nu are ce loc de muncă să descrie.
                </SummaryNote>
              </SummaryRow>
            )}
            {workplaces.map((workplace, index) => {
              const { said, missing } = workplaceSheetSummary(workplace, {
                mobile: mobileOf(workplace),
              });
              return (
                <SummaryRow
                  key={workplace.id}
                  label="Punctul de lucru"
                  help={index === 0 ? 'medicina-muncii.punct-de-lucru' : undefined}
                  testId="risk-sheet-workplace"
                  action={
                    !readOnly && (
                      <SheetAction
                        aria-label={`Modifică: ${workplace.name}`}
                        data-testid="risk-sheet-edit-workplace"
                        onClick={() => setEditingWorkplace(workplace)}
                      />
                    )
                  }
                >
                  <span className="font-medium">{workplace.name}</span>
                  {said && `: ${said}`}
                  {missing.length > 0 && (
                    <SummaryNote className="font-medium text-warning-foreground">
                      De completat: {missing.join(', ')}
                    </SummaryNote>
                  )}
                </SummaryRow>
              );
            })}
          </SummaryList>
        </div>
      )}
      <RiskSheetAnswerDialog state={state} open={answering} onClose={() => setAnswering(null)} />
      <RiskSheetWorkDialog
        clientId={clientId}
        jobPositionId={position.id}
        state={state}
        initial={working}
        onClose={() => setWorking(null)}
      />
      <WorkplaceDialog
        clientId={clientId}
        editing={editingWorkplace}
        initialField={
          editingWorkplace
            ? (firstMissingRiskSheetField(editingWorkplace) ?? 'workplace-sanitary')
            : undefined
        }
        onClose={() => setEditingWorkplace(null)}
      />
    </SectionCard>
  );
}
