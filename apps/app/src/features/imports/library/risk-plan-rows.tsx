import { Button } from '@ssm-usor/ui/components/button';
import { ChevronDown, ChevronUp, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';

import { RiskLevelTile } from '@/features/risk-evaluations/risk-level-tile';

import { DecisionRow, RowActions } from '../decision-row';
import { SourceButton } from '../review-parts';
import type { LabelledSource } from '../review-types';
import {
  type FactorState,
  factorToCompare,
  planFieldsLine,
  planRowsLine,
  type SheetState,
} from './risks-model';

export function PlanRowText({ description, fields }: { description: string; fields: string }) {
  return (
    <>
      <p className="text-sm wrap-anywhere" data-testid="risk-import-plan-row-description">
        {description}
      </p>
      {fields && <p className="text-[13px] text-muted-foreground wrap-anywhere">{fields}</p>}
    </>
  );
}

function PlanRowItem({
  state,
  factors,
  readOnly,
  onEdit,
  onRemove,
  onSource,
}: {
  state: SheetState['planRows'][number];
  factors: readonly FactorState[];
  readOnly: boolean;
  onEdit: (factor: FactorState) => void;
  onRemove: () => void;
  onSource: (source: LabelledSource) => void;
}) {
  const span = state.factor.source;
  const source = {
    file: state.file,
    quote: state.risk,
    near: state.post,
    row: span && span.file === state.file ? { start: span.start, end: span.end } : undefined,
  };
  const added = state.included;
  const comparison = added || readOnly ? null : factorToCompare(state.description, factors);
  return (
    <li
      data-testid="risk-import-plan-row"
      data-key={state.factor.key}
      data-added={added || undefined}
      className="grid gap-x-4 gap-y-2 border-t border-border/70 bg-muted/30 py-3 pr-4 pl-12 sm:grid-cols-[minmax(0,1fr)_auto] sm:pr-5 sm:pl-14"
    >
      <div className="grid min-w-0 gap-1">
        <span className="text-xs font-semibold text-muted-foreground wrap-anywhere">
          {state.post ? `În plan, la „${state.post}”` : 'Din planul de prevenire'}
        </span>
        <PlanRowText description={state.description} fields={planFieldsLine(state)} />
        {comparison && (
          <div className="mt-1 grid justify-items-start gap-1 text-sm wrap-anywhere">
            <p>Compară cu factorul de pe fișă „{comparison.description}”.</p>
            <Button
              type="button"
              variant="link"
              className="h-auto px-0 text-wrap underline"
              aria-label={`Schimbă factorul de pe fișă „${comparison.description}”`}
              onClick={() => onEdit(comparison)}
            >
              Schimbă factorul de pe fișă
            </Button>
          </div>
        )}
        {added && (
          <>
            <div className="mt-1 flex items-center gap-2.5">
              {state.level !== null && <RiskLevelTile level={state.level} />}
              <span className="text-[13px] text-muted-foreground">
                gravitate {state.gravityClass ?? '–'}, probabilitate {state.probabilityClass ?? '–'}
              </span>
            </div>
            <p className="text-[13px] font-medium text-success-foreground">
              Adăugat pe fișă ca factor.
            </p>
          </>
        )}
      </div>
      <RowActions className="sm:items-start">
        {!readOnly && !added && (
          <Button
            type="button"
            variant="outline"
            data-testid="risk-import-plan-row-add"
            aria-label={`Adaugă ca factor: ${state.description}`}
            onClick={() => onEdit(state)}
          >
            <Plus aria-hidden="true" />
            Adaugă ca factor
          </Button>
        )}
        {!readOnly && added && (
          <>
            <Button
              type="button"
              variant="outline"
              data-testid="risk-import-plan-row-edit"
              aria-label={`Schimbă factorul ${state.description}`}
              onClick={() => onEdit(state)}
            >
              <Pencil aria-hidden="true" />
              Schimbă
            </Button>
            <Button
              type="button"
              variant="outline"
              data-testid="risk-import-plan-row-remove"
              aria-label={`Scoate de pe fișă: ${state.description}`}
              onClick={onRemove}
            >
              <X aria-hidden="true" />
              Scoate de pe fișă
            </Button>
          </>
        )}
        <SourceButton
          outlined
          label="Vezi în document"
          sources={[source]}
          onOpen={() => onSource(source)}
        />
      </RowActions>
    </li>
  );
}

export function RiskPlanRows({
  state,
  readOnly,
  onEdit,
  onRemove,
  onSource,
}: {
  state: SheetState;
  readOnly: boolean;
  onEdit: (row: FactorState) => void;
  onRemove: (row: FactorState) => void;
  onSource: (source: LabelledSource) => void;
}) {
  const [open, setOpen] = useState(false);
  const rows = state.planRows;
  if (rows.length === 0) return null;
  const one = rows.length === 1;
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <>
      <DecisionRow
        tone={rows.every((row) => row.included) ? 'done' : 'warning'}
        label="Rânduri fără factor"
        testId="risk-import-plan-rows-row"
        actions={
          <Button
            type="button"
            variant="outline"
            data-testid="risk-import-plan-rows-toggle"
            aria-expanded={open}
            onClick={() => setOpen((shown) => !shown)}
          >
            <Chevron aria-hidden="true" />
            {open
              ? one
                ? 'Ascunde rândul'
                : 'Ascunde rândurile'
              : one
                ? 'Arată rândul'
                : 'Arată rândurile'}
          </Button>
        }
      >
        <span data-testid="risk-import-plan-rows-summary">{planRowsLine(state)}</span>
        {!readOnly && rows.some((row) => !row.included) && (
          <span className="text-[13px] text-muted-foreground">
            Verifică postul și riscul în document. Adaugă doar riscurile care lipsesc de pe fișă.
          </span>
        )}
      </DecisionRow>
      {open && (
        <ul data-testid="risk-import-plan-rows">
          {rows.map((row) => (
            <PlanRowItem
              key={row.factor.key}
              state={row}
              factors={state.factors}
              readOnly={readOnly}
              onEdit={onEdit}
              onRemove={() => onRemove(row)}
              onSource={onSource}
            />
          ))}
        </ul>
      )}
    </>
  );
}
