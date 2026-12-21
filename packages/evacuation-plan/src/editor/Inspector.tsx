import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  CopyPlus,
  PanelRightClose,
  PanelRightOpen,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import { evaluateComplianceChecks, type SyncedFireSafetyItem } from '../checks';
import type { BuildPosterOptions } from '../poster';
import { evaluatePrintSizeChecks } from '../print-size';
import type { EvacuationPlanScene } from '../schema';
import { InspectorElementPanel } from './InspectorElementPanel';
import { InspectorPlanPanel } from './InspectorPlanPanel';
import type { EditorView, PlanHistoryMode, SelectionRef } from './types';

const SELECTION_TYPE_LABELS: Record<SelectionRef['type'], { singular: string; plural: string }> = {
  room: { singular: 'încăpere', plural: 'încăperi' },
  wall: { singular: 'perete', plural: 'pereți' },
  pillar: { singular: 'stâlp', plural: 'stâlpi' },
  ramp: { singular: 'rampă', plural: 'rampe' },
  opening: { singular: 'deschidere', plural: 'deschideri' },
  route: { singular: 'traseu', plural: 'trasee' },
  label: { singular: 'etichetă', plural: 'etichete' },
  symbol: { singular: 'simbol', plural: 'simboluri' },
  pin: { singular: 'punct de afișare', plural: 'puncte de afișare' },
};

interface InspectorProps {
  plan: EvacuationPlanScene;
  view: EditorView;
  selectedItems: readonly SelectionRef[];
  activePinId: string | null;
  exportOptions: BuildPosterOptions;
  inventory?: readonly SyncedFireSafetyItem[];
  collapsed?: boolean;
  deferPrintChecks?: boolean;
  onToggleCollapse?: () => void;
  inSheet?: boolean;
  onDeselect: () => void;
  onSelect: (sel: SelectionRef | null) => void;
  onFocusPin: (pinId: string) => void;
  onDuplicateSelected: () => void;
  onCopySelected: () => void;
  onDeleteSelected: () => void;
  onUpdatePlan: (
    updater: (draft: EvacuationPlanScene) => void,
    recordHistory?: PlanHistoryMode
  ) => void;
}

export function Inspector({
  plan,
  view,
  selectedItems,
  activePinId,
  inventory,
  exportOptions,
  collapsed = false,
  deferPrintChecks = false,
  onToggleCollapse,
  inSheet = false,
  onDeselect,
  onSelect,
  onFocusPin,
  onDuplicateSelected,
  onCopySelected,
  onDeleteSelected,
  onUpdatePlan,
}: InspectorProps) {
  const [checksOpen, setChecksOpen] = useState(false);
  const [settledPrintInput, setSettledPrintInput] = useState(() => ({
    plan,
    exportOptions,
  }));

  if (
    !deferPrintChecks &&
    (settledPrintInput.plan !== plan || settledPrintInput.exportOptions !== exportOptions)
  ) {
    setSettledPrintInput({ plan, exportOptions });
  }

  const printChecks = useMemo(
    () => evaluatePrintSizeChecks(settledPrintInput.plan, settledPrintInput.exportOptions),
    [settledPrintInput.plan, settledPrintInput.exportOptions]
  );
  const complianceChecks = useMemo(
    () => evaluateComplianceChecks(plan, inventory),
    [plan, inventory]
  );
  const checks = useMemo(
    () => [...complianceChecks, ...printChecks],
    [complianceChecks, printChecks]
  );
  const issueCount = checks.filter((c) => c.level !== 'ok').length;

  if (collapsed && !inSheet) {
    return (
      <aside
        data-testid="evacuation-inspector-rail"
        aria-label="Detaliile planului (restrâns)"
        className="hidden w-12 shrink-0 flex-col items-center gap-1.5 border-l border-border bg-card py-2.5 md:flex"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Extinde panoul Detaliile planului"
          title="Extinde panoul Detaliile planului"
          onClick={onToggleCollapse}
        >
          <PanelRightOpen className="size-4" aria-hidden="true" />
        </Button>
        <div className="my-1 h-px w-6 bg-border" aria-hidden="true" />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={
            issueCount === 0
              ? `${checks.length} verificări automate fără observații`
              : `${issueCount} verificări necesită atenție`
          }
          title={
            issueCount === 0
              ? `${checks.length} verificări automate fără observații`
              : `${issueCount} verificări necesită atenție`
          }
          onClick={() => {
            setChecksOpen(true);
            onToggleCollapse?.();
          }}
        >
          {issueCount === 0 ? (
            <CheckCircle2 className="size-4 text-success-foreground" aria-hidden="true" />
          ) : (
            <AlertTriangle className="size-4 text-warning-foreground" aria-hidden="true" />
          )}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Deschide detaliile planului"
          title="Detaliile planului"
          onClick={onToggleCollapse}
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
        </Button>
      </aside>
    );
  }

  const singleSelected = selectedItems.length === 1 ? selectedItems[0]! : null;
  const showingSelection = view === 'edit' && selectedItems.length > 0;
  const selectionTitle =
    selectedItems.length > 1 ? `${selectedItems.length} elemente selectate` : 'Element selectat';

  const typeCounts =
    selectedItems.length > 1
      ? (Object.keys(SELECTION_TYPE_LABELS) as SelectionRef['type'][])
          .map((type) => ({
            type,
            count: selectedItems.filter((item) => item.type === type).length,
          }))
          .filter((entry) => entry.count > 0)
      : [];

  const panelHeader = !inSheet && (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
      <span className="truncate text-sm font-semibold text-foreground">
        {showingSelection ? selectionTitle : 'Detaliile planului'}
      </span>
      <div className="flex items-center gap-1">
        {showingSelection && (
          <Button type="button" variant="secondary" size="xs" onClick={onDeselect}>
            <X className="size-3" aria-hidden="true" />
            Închide
          </Button>
        )}
        {onToggleCollapse && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Restrânge panoul Detaliile planului"
            title="Restrânge panoul Detaliile planului"
            onClick={onToggleCollapse}
          >
            <PanelRightClose className="size-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <aside
      data-testid="evacuation-inspector-panel"
      aria-label={showingSelection ? selectionTitle : 'Detaliile planului'}
      className={cn(
        'flex min-h-0 flex-col bg-card',
        inSheet ? 'w-full' : 'hidden w-[316px] shrink-0 border-l border-border md:flex'
      )}
    >
      {panelHeader}
      {showingSelection ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5">
          {inSheet && (
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-foreground">{selectionTitle}</span>
              <Button type="button" variant="secondary" size="xs" onClick={onDeselect}>
                <X className="size-3" aria-hidden="true" />
                Închide
              </Button>
            </div>
          )}
          {singleSelected ? (
            <InspectorElementPanel
              plan={plan}
              selected={singleSelected}
              onDeleteSelected={onDeleteSelected}
              onUpdatePlan={onUpdatePlan}
            />
          ) : (
            <div data-testid="evacuation-multi-select-panel" className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {typeCounts.map(({ type, count }) => {
                  const labels = SELECTION_TYPE_LABELS[type];
                  return (
                    <span
                      key={type}
                      className="inline-flex items-center rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-foreground tabular-nums"
                    >
                      {count} {count === 1 ? labels.singular : labels.plural}
                    </span>
                  );
                })}
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Trage orice element selectat sau folosește săgețile pentru a muta grupul.{' '}
                <strong className="font-medium text-foreground">Shift+click</strong> adaugă sau
                elimină elemente.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="evp-multi-duplicate"
                  onClick={onDuplicateSelected}
                >
                  <CopyPlus className="size-3.5" aria-hidden="true" />
                  Duplică
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="evp-multi-copy"
                  onClick={onCopySelected}
                >
                  <Copy className="size-3.5" aria-hidden="true" />
                  Copiază
                </Button>
              </div>
              <Button
                type="button"
                variant="destructive-soft"
                size="sm"
                className="w-full"
                data-testid="evp-multi-delete"
                onClick={onDeleteSelected}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                Șterge selecția ({selectedItems.length})
              </Button>
            </div>
          )}
        </div>
      ) : (
        <InspectorPlanPanel
          plan={plan}
          view={view}
          activePinId={activePinId}
          checks={checks}
          issueCount={issueCount}
          checksOpen={checksOpen}
          onToggleChecksOpen={() => setChecksOpen((open) => !open)}
          onSelect={onSelect}
          onFocusPin={onFocusPin}
          onUpdatePlan={onUpdatePlan}
        />
      )}
    </aside>
  );
}
