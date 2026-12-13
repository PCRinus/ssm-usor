import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import {
  AlertTriangle,
  CheckCircle2,
  PanelRightClose,
  PanelRightOpen,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useState } from 'react';

import { evaluateComplianceChecks, type SyncedFireSafetyItem } from '../checks';
import type { EvacuationPlanScene } from '../schema';
import { InspectorElementPanel } from './InspectorElementPanel';
import { InspectorPlanPanel } from './InspectorPlanPanel';
import type { EditorView, PlanHistoryMode, SelectionRef } from './types';

interface InspectorProps {
  plan: EvacuationPlanScene;
  view: EditorView;
  selected: SelectionRef | null;
  activePinId: string | null;
  inventory?: readonly SyncedFireSafetyItem[];
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  inSheet?: boolean;
  onDeselect: () => void;
  onSelect: (sel: SelectionRef | null) => void;
  onFocusPin: (pinId: string) => void;
  onDeleteSelected: () => void;
  onUpdatePlan: (
    updater: (draft: EvacuationPlanScene) => void,
    recordHistory?: PlanHistoryMode
  ) => void;
}

export function Inspector({
  plan,
  view,
  selected,
  activePinId,
  inventory,
  collapsed = false,
  onToggleCollapse,
  inSheet = false,
  onDeselect,
  onSelect,
  onFocusPin,
  onDeleteSelected,
  onUpdatePlan,
}: InspectorProps) {
  const [checksOpen, setChecksOpen] = useState(false);

  const checks = evaluateComplianceChecks(plan, inventory);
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
              ? `Planul trece toate cele ${checks.length} verificări`
              : `${issueCount} verificări necesită atenție`
          }
          title={
            issueCount === 0
              ? `Planul trece toate cele ${checks.length} verificări`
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

  const showingElement = view === 'edit' && selected != null;

  const panelHeader = !inSheet && (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
      <span className="truncate text-sm font-semibold text-foreground">
        {showingElement ? 'Element selectat' : 'Detaliile planului'}
      </span>
      <div className="flex items-center gap-1">
        {showingElement && (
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
      aria-label={showingElement ? 'Proprietăți element selectat' : 'Detaliile planului'}
      className={cn(
        'flex min-h-0 flex-col bg-card',
        inSheet ? 'w-full' : 'hidden w-[316px] shrink-0 border-l border-border md:flex'
      )}
    >
      {panelHeader}
      {showingElement ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5">
          {inSheet && (
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-foreground">Element selectat</span>
              <Button type="button" variant="secondary" size="xs" onClick={onDeselect}>
                <X className="size-3" aria-hidden="true" />
                Închide
              </Button>
            </div>
          )}
          <InspectorElementPanel
            plan={plan}
            selected={selected}
            onDeleteSelected={onDeleteSelected}
            onUpdatePlan={onUpdatePlan}
          />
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
