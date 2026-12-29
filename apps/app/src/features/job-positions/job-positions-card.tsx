import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { useIsMobile } from '@ssm-usor/ui/hooks/use-mobile';
import { toast } from '@ssm-usor/ui/lib/toast';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { BriefcaseBusiness, FileDown, Plus, SearchX } from 'lucide-react';
import { forwardRef, useMemo, useRef, useState } from 'react';

import {
  getListJobPositionsQueryKey,
  getListRiskEvaluationsQueryKey,
  useListJobPositions,
  useListRiskEvaluations,
  useRemoveJobPosition,
} from '@/api/generated/api';
import { apiErrorReason, ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { keepOpener, openedHere } from '@/app/opener';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { EmptyState, ListEmpty } from '@/components/empty-state';
import { HelpLink } from '@/components/help-link';
import { ListCardHeader, ListCount } from '@/components/list-card-header';
import { AppliedFilters } from '@/components/list-filters/applied-filters';
import { ListFilters } from '@/components/list-filters/list-filters';
import type { ListFilterValues } from '@/components/list-filters/types';
import { listFilterSearch } from '@/components/list-filters/url';
import { LoadFailed } from '@/components/load-failed';
import { useFocusRequest } from '@/features/missing-data/focus';
import { ClientRiskSheetCopiesDialog } from '@/features/risk-factor-sheets/risk-sheet-copies';
import { commonFailure } from '@/lib/api-errors';

import { BulkEvaluationDialog, BulkInstructionsDialog } from './bulk-position-dialogs';
import { jobPositionColumns } from './job-position-columns';
import { JobPositionDialog, type JobPositionEditing } from './job-position-dialog';
import {
  defaultJobPositionSort,
  isUndecided,
  jobPositionFacets,
  type JobPositionFilterKey,
  jobPositionFilterKeys,
  jobPositionGaps,
  type JobPositionRow,
  type JobPositionSortKey,
  positionNoun,
  shownJobPositions,
} from './job-position-list';
import { employeeCountLabel, type JobPosition } from './job-position-schema';
import { JobPositionsSelectionBar } from './job-positions-selection-bar';
import { type BulkAction, useBulkPositionActions } from './use-bulk-position-actions';

const route = getRouteApi('/_authenticated/clienti/$clientId/posturi/');

const rowKey = (row: JobPositionRow) => row.position.id;

const withEquipment = (rows: readonly JobPositionRow[]) =>
  rows.filter(({ position }) => position.equipmentCount > 0);
const withoutDecision = (rows: readonly JobPositionRow[]) =>
  rows.filter(
    ({ position }) => position.equipmentCount === 0 && position.needsProtectiveEquipment !== false
  );

// The posts a client employs people in (ADR 006). `readOnly` is an archived client.
export function JobPositionsCard({
  clientId,
  readOnly,
  focus,
}: {
  clientId: string;
  readOnly: boolean;
  focus?: 'add-position';
}) {
  const { request, queryClient, key } = useApi();
  const search = route.useSearch();
  const navigate = useNavigate();
  const routeNavigate = route.useNavigate();
  const phone = useIsMobile();
  const positions = useListJobPositions(clientId, {
    request,
    query: { queryKey: key(getListJobPositionsQueryKey(clientId)) },
  });
  const evaluations = useListRiskEvaluations(clientId, {
    request,
    query: { queryKey: key(getListRiskEvaluationsQueryKey(clientId)) },
  });
  const remove = useRemoveJobPosition({ request });
  const [editing, setEditing] = useState<JobPositionEditing>(null);
  const [removing, setRemoving] = useState<JobPosition | null>(null);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  // The rows are fixed when the dialog opens: the refetch after saving must not change what it
  // says while it is still on screen.
  const [bulkDialog, setBulkDialog] = useState<{
    action: BulkAction;
    rows: readonly JobPositionRow[];
    open: boolean;
  } | null>(null);
  // Only what failed stays chosen, to be tried again. A row a filter now hides must not stay ticked.
  const bulk = useBulkPositionActions(clientId, (failedIds) => setChosen(new Set(failedIds)));
  const addRef = useRef<HTMLButtonElement>(null);
  useFocusRequest(focus === 'add-position', {
    ready: positions.isSuccess,
    anchor: () => addRef.current,
    open: readOnly ? undefined : () => setEditing('new'),
  });

  const rows = useMemo<JobPositionRow[]>(() => {
    const evaluationOf = new Map(
      (evaluations.data?.items ?? []).flatMap((evaluation) =>
        evaluation.jobPosition ? [[evaluation.jobPosition.id, evaluation] as const] : []
      )
    );
    return (positions.data?.items ?? []).map((position) => ({
      position,
      evaluation: evaluations.data ? (evaluationOf.get(position.id) ?? null) : undefined,
    }));
  }, [positions.data, evaluations.data]);
  // An archived client has nothing left to complete.
  const facets = readOnly
    ? jobPositionFacets.filter((facet) => facet.key !== 'missing')
    : jobPositionFacets;
  const listFilters = listFilterSearch({ keys: jobPositionFilterKeys, facets, search });
  const filtered = listFilters.applied;
  const shown = shownJobPositions(rows, { ...search, ...listFilters.values });
  // Which posts lack an evaluation is not known until the evaluations are in.
  const waiting = Boolean(listFilters.values.missing) && evaluations.isPending;
  // A post a filter hides is not acted on.
  const selected = readOnly ? [] : shown.filter((row) => chosen.has(row.position.id));
  const all = rows.length;
  const undecided =
    readOnly || !evaluations.isSuccess ? 0 : rows.filter((row) => isUndecided(row)).length;

  const changeSearch = (next: Partial<typeof search>) =>
    void routeNavigate({
      state: keepOpener,
      replace: true,
      resetScroll: false,
      search: (prev) => ({ ...prev, ...next }),
    });
  const changeFilters = (values: ListFilterValues<JobPositionFilterKey>) =>
    changeSearch(listFilters.searchOf(values));
  const columns = useMemo(
    () =>
      jobPositionColumns({
        clientId,
        readOnly,
        onEdit: setEditing,
        onRemove: setRemoving,
      }),
    [clientId, readOnly]
  );

  const picking = bulkDialog?.open ? bulkDialog.action : null;
  const pickedRows = bulkDialog?.rows ?? [];
  const instructionsDomain = bulkDialog?.action === 'su' ? 'su' : 'ssm';
  const closeBulkDialog = () => setBulkDialog((current) => current && { ...current, open: false });

  function bulkAction(action: BulkAction) {
    const open = () => setBulkDialog({ action, rows: selected, open: true });
    if (action !== 'equipment') return open();
    const equipped = withEquipment(selected);
    const undecidedRows = withoutDecision(selected);
    if (equipped.length > 0 && undecidedRows.length > 0) return open();
    if (undecidedRows.length > 0) return void bulk.markNoEquipment(undecidedRows);
    toast.info(
      equipped.length > 0
        ? 'Posturile alese au deja articole de echipament; au rămas cum erau.'
        : 'Posturile alese sunt deja notate că nu necesită echipament.'
    );
  }

  async function removePosition(position: JobPosition) {
    setError(null);
    try {
      await remove.mutateAsync({ clientId, jobPositionId: position.id });
      toast.success(`Postul „${position.name}” a fost șters.`);
    } catch (cause) {
      setError(
        commonFailure(cause) ??
          (apiErrorReason(cause) === 'job_position_held'
            ? `Pe postul „${position.name}” mai sunt lucrători. Mută-i pe alt post înainte să îl ștergi.`
            : cause instanceof ApiHttpError && cause.status === 404
              ? `Postul „${position.name}” nu mai există la acest client.`
              : 'Nu am putut șterge postul de lucru. Verifică conexiunea și încearcă din nou.')
      );
    }
    setRemoving(null);
    // Also after a failure: the list on screen may be out of date.
    await queryClient.invalidateQueries({ queryKey: getListJobPositionsQueryKey(clientId) });
  }

  const empty = positions.isSuccess && all === 0;

  return (
    <div
      data-testid="job-positions-card"
      className="scroll-mt-32 overflow-hidden rounded-lg border bg-card"
    >
      {empty ? (
        <ListEmpty>
          <EmptyState
            icon={BriefcaseBusiness}
            title="Niciun post de lucru încă"
            data-testid="job-positions-empty"
            actions={!readOnly && <AddButton ref={addRef} onClick={() => setEditing('new')} />}
          >
            {readOnly
              ? 'Clientul nu are posturi de lucru și, fiind arhivat, nu i se mai adaugă.'
              : 'Adaugă posturile clientului sau începe cu lucrătorii: fiecare funcție nouă devine un post. Din documentația clientului le poți completa pe toate odată.'}
          </EmptyState>
        </ListEmpty>
      ) : (
        <>
          {positions.isSuccess && (
            <>
              {selected.length > 0 ? (
                <JobPositionsSelectionBar
                  count={selected.length}
                  running={bulk.running}
                  evaluationsKnown={evaluations.isSuccess}
                  onClear={() => setChosen(new Set())}
                  onAction={bulkAction}
                />
              ) : (
                <ListCardHeader>
                  <ListFilters
                    facets={facets}
                    values={listFilters.values}
                    onChange={changeFilters}
                    total={shown.length}
                    applyLabel={(pending) =>
                      `Arată ${positionNoun(
                        shownJobPositions(rows, listFilters.searchOf(pending)).length
                      )}`
                    }
                    countLabel={positionNoun}
                    testId="job-positions-filters"
                    align="start"
                  />
                  <div className="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-1 sm:order-none sm:w-auto">
                    <ListCount testId="job-positions-count" className="ml-0">
                      {filtered ? (
                        <>
                          <b className="font-semibold text-foreground">{shown.length}</b> din{' '}
                          {phone ? all : positionNoun(all)}
                        </>
                      ) : (
                        positionNoun(all)
                      )}
                    </ListCount>
                    {undecided > 0 && (
                      <span className="text-sm whitespace-nowrap">
                        <Button
                          variant="link"
                          className="h-auto p-0 text-warning-foreground"
                          data-testid="job-positions-undecided"
                          onClick={() =>
                            changeSearch({
                              missing: [...jobPositionGaps],
                              staffCategory: undefined,
                            })
                          }
                        >
                          {positionNoun(undecided)} de completat
                        </Button>
                        <HelpLink
                          topic="posturi.de-stabilit"
                          label="Ajutor: Posturi de completat"
                          className="ml-1"
                        />
                      </span>
                    )}
                  </div>
                  <div className="ml-auto flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      className="h-auto min-h-9 shrink whitespace-normal max-sm:has-[>svg]:px-2"
                      data-testid="job-positions-risk-sheet-copies"
                      onClick={() => setCopying(true)}
                    >
                      <FileDown aria-hidden="true" />
                      <span className="sm:hidden">Fișe pentru controlul periodic</span>
                      <span className="max-sm:hidden">
                        Descarcă fișele pentru controlul periodic
                      </span>
                    </Button>
                    {!readOnly && <AddButton ref={addRef} onClick={() => setEditing('new')} />}
                  </div>
                </ListCardHeader>
              )}
              <AppliedFilters
                facets={facets}
                values={listFilters.values}
                onChange={changeFilters}
                testId="job-positions-applied-filters"
              />
            </>
          )}
          {error && (
            <div className="border-b px-5 py-3">
              <Notice variant="destructive" data-testid="job-positions-error">
                {error}
              </Notice>
            </div>
          )}
          <DataTable
            testId="job-positions-table"
            rowTestId="job-position-row"
            label="Posturile de lucru ale clientului"
            columns={columns}
            data={positions.isSuccess && !waiting ? shown : undefined}
            rowKey={rowKey}
            selection={
              readOnly
                ? undefined
                : {
                    state: (row) => chosen.has(row.position.id),
                    onChange: (changed, checked) => {
                      const next = new Set(chosen);
                      for (const { position } of changed) {
                        if (checked) next.add(position.id);
                        else next.delete(position.id);
                      }
                      setChosen(next);
                    },
                    label: (row) => `Alege ${row.position.name}`,
                    pageLabel: 'Alege toate posturile afișate',
                    testId: 'job-position-select',
                  }
            }
            onRowClick={(row) =>
              void navigate({
                to: '/clienti/$clientId/posturi/$jobPositionId',
                state: openedHere,
                params: { clientId, jobPositionId: row.position.id },
              })
            }
            status={waiting ? 'pending' : positions.status}
            sort={{
              sort: search.sort ?? defaultJobPositionSort.sort,
              order: search.order ?? defaultJobPositionSort.order,
            }}
            onSortChange={(next) =>
              changeSearch({
                sort:
                  next.sort === defaultJobPositionSort.sort
                    ? undefined
                    : (next.sort as JobPositionSortKey),
                order: next.order === defaultJobPositionSort.order ? undefined : next.order,
              })
            }
            error={
              <LoadFailed
                error={positions.error}
                busy={positions.isFetching}
                onRetry={() => void positions.refetch()}
              >
                Nu am putut încărca posturile de lucru.
              </LoadFailed>
            }
            empty={
              <EmptyState
                icon={SearchX}
                title="Niciun post nu se potrivește"
                data-testid="job-positions-empty-filtered"
                actions={
                  <Button
                    variant="outline"
                    data-testid="job-positions-empty-filtered-clear"
                    onClick={() => changeFilters({})}
                  >
                    Șterge filtrele
                  </Button>
                }
              >
                Niciun post al clientului nu se potrivește filtrelor. Scoate un filtru de mai sus
                sau pornește din nou de la toate posturile.
              </EmptyState>
            }
          />
        </>
      )}
      <JobPositionDialog clientId={clientId} editing={editing} onClose={() => setEditing(null)} />
      <BulkInstructionsDialog
        open={picking === 'ssm' || picking === 'su'}
        domain={instructionsDomain}
        rows={pickedRows}
        busy={bulk.running !== null}
        onApply={(moduleIds) => bulk.addInstructions(pickedRows, instructionsDomain, moduleIds)}
        onClose={closeBulkDialog}
      />
      <BulkEvaluationDialog
        open={picking === 'evaluation'}
        rows={pickedRows}
        busy={bulk.running !== null}
        onApply={(profileId) => bulk.addEvaluation(pickedRows, profileId)}
        onClose={closeBulkDialog}
      />
      {picking === 'equipment' && (
        <ConfirmDialog
          open
          destructive={false}
          testId="job-positions-bulk-equipment"
          title="Unele posturi au deja echipament"
          confirmLabel="Notează restul"
          pendingLabel="Se salvează…"
          onConfirm={async () => {
            await bulk.markNoEquipment(withoutDecision(pickedRows));
            closeBulkDialog();
          }}
          onClose={closeBulkDialog}
        >
          {withEquipment(pickedRows).length === 1
            ? 'Un post ales are articole de echipament și rămâne cum este.'
            : `${positionNoun(withEquipment(pickedRows).length)} alese au articole de echipament și rămân cum sunt.`}{' '}
          Notăm că {positionNoun(withoutDecision(pickedRows).length)} nu necesită echipament.
        </ConfirmDialog>
      )}
      <ClientRiskSheetCopiesDialog
        clientId={clientId}
        open={copying}
        onClose={() => setCopying(false)}
      />
      {removing && (
        <ConfirmDialog
          open
          confirmDisabled={removing.employeeCount > 0}
          testId="job-position-remove"
          title="Ștergi postul de lucru?"
          confirmLabel="Șterge"
          pendingLabel="Se șterge…"
          onConfirm={() => removePosition(removing)}
          onClose={() => setRemoving(null)}
        >
          <span className="font-medium text-foreground">{removing.name}</span>
          {removing.employeeCount > 0
            ? ` este ocupat acum: ${employeeCountLabel(removing.employeeCount).toLowerCase()}. Un post se poate șterge doar după ce oamenii de pe el trec pe alt post sau pleacă.`
            : ' nu va mai apărea în listă și nu va mai putea fi ales pentru un lucrător. Dacă un fost lucrător îl are în evidență, postul se arhivează și nu îl mai poți deschide. Altfel, se șterg definitiv și fișa lui de evaluare, echipamentul și răspunsurile pentru medicina muncii. Instrucțiunile rămân în bibliotecă.'}
        </ConfirmDialog>
      )}
    </div>
  );
}

const AddButton = forwardRef<HTMLButtonElement, { className?: string; onClick: () => void }>(
  function AddButton({ className, onClick }, ref) {
    return (
      <Button ref={ref} className={className} data-testid="job-position-add" onClick={onClick}>
        <Plus aria-hidden="true" />
        Adaugă un post
      </Button>
    );
  }
);
