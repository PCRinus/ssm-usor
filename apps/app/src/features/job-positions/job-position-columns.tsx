import { trainingIntervalLabel } from '@ssm-usor/contracts';
import { Link } from '@tanstack/react-router';

import { openedHere } from '@/app/opener';
import { CellEmpty, CellNote } from '@/components/data-table/cell-note';
import { createDataTableColumns } from '@/components/data-table/columns';
import {
  instructionCountOf,
  instructionStateLabel,
} from '@/features/instructions/instruction-schema';
import { equipmentStateLabel } from '@/features/protective-equipment/equipment-schema';
import {
  evaluationLevelLabel,
  evaluationNeedsAttention,
  factorsNote,
} from '@/features/risk-evaluations/risk-evaluation-schema';
import { riskSheetMissingNote } from '@/features/risk-factor-sheets/risk-sheet-state';

import { cellLinkClass, type CellState } from './cell-link';
import { CellLinkLabel, PositionMenu, StateLink, WorkersCell } from './job-position-cells';
import type { JobPositionRow } from './job-position-list';
import { type JobPosition, staffCategoryShortLabels } from './job-position-schema';
import { positionSections } from './position-sections';

const helper = createDataTableColumns<JobPositionRow>();

const headerLines = (first: string, second: string) => () => (
  <span className="whitespace-normal leading-tight">
    {first}
    <br />
    {second}
  </span>
);

export function positionFacts(position: JobPosition) {
  const interval = position.trainingIntervalMonths;
  return [
    staffCategoryShortLabels[position.staffCategory],
    position.workZone,
    interval &&
      (interval === 1 ? 'instruire lunară' : `instruire ${trainingIntervalLabel(interval)}`),
  ]
    .filter(Boolean)
    .join(' · ');
}

// Sortable column ids are the list's sort keys.
export function jobPositionColumns({
  clientId,
  readOnly,
  onEdit,
  onRemove,
}: {
  clientId: string;
  readOnly: boolean;
  onEdit: (position: JobPosition) => void;
  onRemove: (position: JobPosition) => void;
}) {
  return helper.columns([
    helper.accessor((row) => row.position.name, {
      id: 'name',
      header: 'Post',
      enableSorting: true,
      meta: {
        headerClassName: 'w-full min-w-44 @7xl:w-1/4',
        cellClassName: 'whitespace-normal',
        skeletonClassName: 'w-40',
      },
      cell: ({ row }) => {
        const { position } = row.original;
        return (
          <>
            <Link
              to="/clienti/$clientId/posturi/$jobPositionId"
              state={openedHere}
              params={{ clientId, jobPositionId: position.id }}
              data-testid="job-position-open"
              className="font-medium [overflow-wrap:anywhere] hover:underline"
            >
              {position.name}
            </Link>
            <CellNote className="[overflow-wrap:anywhere]" data-testid="job-position-facts">
              {positionFacts(position)}
            </CellNote>
          </>
        );
      },
    }),
    helper.accessor((row) => row.position.employeeCount, {
      id: 'employees',
      header: 'Lucrători',
      enableSorting: true,
      sortDescFirst: true,
      meta: { headerClassName: 'min-w-32', skeletonClassName: 'w-20' },
      cell: ({ row }) => (
        <WorkersCell clientId={clientId} position={row.original.position} readOnly={readOnly} />
      ),
    }),
    helper.display({
      id: 'equipment',
      header: 'EIP',
      meta: { headerClassName: 'min-w-28', skeletonClassName: 'w-20' },
      cell: ({ row }) => {
        const { position } = row.original;
        return (
          <StateLink
            clientId={clientId}
            position={position}
            section={positionSections.equipment}
            state={
              position.needsProtectiveEquipment === null
                ? 'todo'
                : position.needsProtectiveEquipment
                  ? 'done'
                  : 'none'
            }
            readOnly={readOnly}
            label={equipmentStateLabel(position)}
            testId="job-position-equipment"
          />
        );
      },
    }),
    ...(['ssm', 'su'] as const).map((domain) =>
      helper.display({
        id: domain === 'ssm' ? 'instructions' : 'fireInstructions',
        header: headerLines('Instrucțiuni', domain === 'ssm' ? 'SSM' : 'SU'),
        meta: { headerClassName: 'min-w-34', skeletonClassName: 'w-24' },
        cell: ({ row }) => {
          const { position } = row.original;
          const count = instructionCountOf(position, domain);
          return (
            <StateLink
              clientId={clientId}
              position={position}
              section={
                domain === 'ssm' ? positionSections.instructions : positionSections.fireInstructions
              }
              state={count > 0 ? 'done' : 'todo'}
              readOnly={readOnly}
              label={instructionStateLabel(count)}
              testId={
                domain === 'ssm' ? 'job-position-instructions' : 'job-position-fire-instructions'
              }
            />
          );
        },
      })
    ),
    helper.accessor((row) => row.evaluation?.globalRiskLevel ?? null, {
      id: 'risk',
      header: headerLines('Fișa de evaluare', 'a riscurilor'),
      enableSorting: true,
      sortDescFirst: true,
      meta: { headerClassName: 'min-w-43', skeletonClassName: 'w-28' },
      cell: ({ row }) => {
        const { position, evaluation } = row.original;
        if (evaluation === undefined) return <CellEmpty />;
        const evaluated = evaluation !== null && evaluation.factorCount > 0;
        const state: CellState = evaluationNeedsAttention(evaluation) ? 'todo' : 'done';
        return (
          <>
            <Link
              to="/clienti/$clientId/posturi/$jobPositionId/fisa-de-evaluare"
              state={openedHere}
              params={{ clientId, jobPositionId: position.id }}
              data-testid="job-position-risk"
              className={cellLinkClass(state, readOnly)}
            >
              <CellLinkLabel state={state} label={evaluationLevelLabel(evaluation)} />
            </Link>
            {evaluated && evaluation.globalRiskLevel !== null && (
              <CellNote data-testid="job-position-factors">
                {factorsNote(evaluation.factorCount)}
              </CellNote>
            )}
          </>
        );
      },
    }),
    helper.display({
      id: 'riskSheet',
      header: headerLines('Medicina', 'muncii'),
      meta: {
        headerClassName: 'min-w-32',
        cellClassName: 'whitespace-normal',
        skeletonClassName: 'w-24',
      },
      cell: ({ row }) => {
        const { position } = row.original;
        const complete = position.riskSheetUnansweredCount === 0;
        const missing = riskSheetMissingNote(position);
        return (
          <>
            <StateLink
              clientId={clientId}
              position={position}
              section={positionSections.riskFactorSheet}
              state={complete ? 'complete' : 'todo'}
              readOnly={readOnly}
              label={complete ? 'Completă' : 'De completat'}
              testId="job-position-risk-sheet"
            />
            {missing && (
              <CellNote data-testid="job-position-risk-sheet-missing">{missing}</CellNote>
            )}
          </>
        );
      },
    }),
    helper.display({
      id: 'actions',
      header: () => <span className="sr-only">Acțiuni</span>,
      meta: { headerClassName: 'w-14', cellClassName: 'text-right', skeletonClassName: 'hidden' },
      cell: ({ row }) => (
        <PositionMenu
          clientId={clientId}
          position={row.original.position}
          readOnly={readOnly}
          onEdit={onEdit}
          onRemove={onRemove}
        />
      ),
    }),
  ]);
}
