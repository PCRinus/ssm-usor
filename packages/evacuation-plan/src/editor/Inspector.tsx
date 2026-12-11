import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Input } from '@ssm-usor/ui/components/input';
import { Label } from '@ssm-usor/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Separator } from '@ssm-usor/ui/components/separator';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { cn } from '@ssm-usor/ui/lib/utils';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  PanelRightClose,
  PanelRightOpen,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { evaluateComplianceChecks, type SyncedFireSafetyItem } from '../checks';
import {
  clamp,
  facingDirectionLabel,
  OPENING_MAX_WIDTH,
  OPENING_MIN_WIDTH,
  posterRotationForFacing,
  snapToGrid,
} from '../geometry';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type EvacuationDirection,
  evacuationDirections,
  type EvacuationInstructionStyle,
  type EvacuationLabelSize,
  type EvacuationLiftProhibitionMode,
  type EvacuationOpeningKind,
  type EvacuationPaperFormat,
  type EvacuationPlanMeta,
  type EvacuationPlanScene,
  type EvacuationPosterLayout,
  type EvacuationRoomKind,
  type EvacuationSmokingRule,
  MAX_OCCUPANCY,
} from '../schema';
import { OPENING_STYLES, ROOM_STYLES, SYMBOL_BY_KIND } from '../symbols';
import type { EditorView, PlanHistoryMode, SelectionRef } from './types';

interface NumericDraftInputProps {
  id: string;
  value: number | null;
  min: number;
  max?: number;
  step?: number;
  placeholder?: string;
  allowEmpty?: boolean;
  snap?: (v: number) => number;
  className?: string;
  onCommit: (next: number | null) => void;
}

function NumericDraftInput({
  id,
  value,
  min,
  max,
  step,
  placeholder,
  allowEmpty = false,
  snap,
  className,
  onCommit,
}: NumericDraftInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const skipCommitOnBlurRef = useRef(false);

  const commit = (raw: string) => {
    draftRef.current = null;
    const trimmed = raw.trim();
    if (trimmed === '') {
      if (allowEmpty && value !== null) {
        onCommit(null);
      }
      setDraft(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(null);
      return;
    }
    const snapped = snap ? snap(parsed) : parsed;
    const clamped = clamp(snapped, min, max ?? Number.POSITIVE_INFINITY);
    if (clamped !== value) {
      onCommit(clamped);
    }
    setDraft(null);
  };

  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });

  useEffect(() => {
    return () => {
      if (!skipCommitOnBlurRef.current && draftRef.current !== null) {
        commitRef.current(draftRef.current);
      }
    };
  }, []);

  return (
    <Input
      id={id}
      type="number"
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      className={cn('h-9 text-sm md:text-sm', className)}
      value={draft ?? (value == null ? '' : String(value))}
      onFocus={() => {
        skipCommitOnBlurRef.current = false;
        const initialText = value == null ? '' : String(value);
        draftRef.current = initialText;
        setDraft(initialText);
      }}
      onChange={(e) => {
        draftRef.current = e.target.value;
        setDraft(e.target.value);
      }}
      onBlur={() => {
        if (skipCommitOnBlurRef.current) {
          skipCommitOnBlurRef.current = false;
          draftRef.current = null;
          setDraft(null);
          return;
        }
        if (draftRef.current !== null) commit(draftRef.current);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          skipCommitOnBlurRef.current = true;
          draftRef.current = null;
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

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

const fieldLabelClass = 'text-xs font-medium text-section-tab-foreground';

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

  const updateMeta = <K extends keyof EvacuationPlanMeta>(
    key: K,
    val: EvacuationPlanMeta[K],
    recordHistory?: PlanHistoryMode
  ) => {
    onUpdatePlan(
      (draft) => {
        draft.meta[key] = val;
      },
      recordHistory ?? `meta:${key}`
    );
  };

  const panelHeader = !inSheet && (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
      <span className="truncate text-sm font-semibold text-foreground">
        {view === 'edit' && selected ? 'Element selectat' : 'Detaliile planului'}
      </span>
      <div className="flex items-center gap-1">
        {view === 'edit' && selected && (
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

  if (view === 'edit' && selected) {
    return (
      <aside
        data-testid="evacuation-inspector-panel"
        aria-label="Proprietăți element selectat"
        className={cn(
          'flex min-h-0 flex-col bg-card',
          inSheet ? 'w-full' : 'hidden w-[316px] shrink-0 border-l border-border md:flex'
        )}
      >
        {panelHeader}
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

          {selected.type === 'room' &&
            (() => {
              const room = plan.rooms.find((r) => r.id === selected.id);
              if (!room) return null;
              return (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="evp-room-label" className={fieldLabelClass}>
                      Denumire încăpere
                    </Label>
                    <Input
                      id="evp-room-label"
                      type="text"
                      className="h-9"
                      value={room.label}
                      onChange={(e) =>
                        onUpdatePlan((d) => {
                          const target = d.rooms.find((x) => x.id === room.id);
                          if (target) target.label = e.target.value;
                        }, `room:${room.id}:label`)
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="evp-room-kind" className={fieldLabelClass}>
                      Tip spațiu
                    </Label>
                    <NativeSelect
                      id="evp-room-kind"
                      size="sm"
                      className="h-9"
                      value={room.kind}
                      onChange={(e) =>
                        onUpdatePlan((d) => {
                          const target = d.rooms.find((x) => x.id === room.id);
                          if (target) target.kind = e.target.value as EvacuationRoomKind;
                        }, true)
                      }
                    >
                      {Object.values(ROOM_STYLES).map((st) => (
                        <NativeSelectOption key={st.kind} value={st.kind}>
                          {st.labelRo}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <Label htmlFor="evp-room-w" className={fieldLabelClass}>
                        Lățime (px)
                      </Label>
                      <NumericDraftInput
                        key={`${room.id}-w`}
                        id="evp-room-w"
                        value={room.w}
                        min={60}
                        max={CANVAS_WIDTH - 40}
                        step={20}
                        snap={snapToGrid}
                        onCommit={(next) => {
                          if (next == null) return;
                          onUpdatePlan((d) => {
                            const target = d.rooms.find((x) => x.id === room.id);
                            if (target) target.w = next;
                          }, true);
                        }}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="evp-room-h" className={fieldLabelClass}>
                        Înălțime (px)
                      </Label>
                      <NumericDraftInput
                        key={`${room.id}-h`}
                        id="evp-room-h"
                        value={room.h}
                        min={60}
                        max={CANVAS_HEIGHT - 40}
                        step={20}
                        snap={snapToGrid}
                        onCommit={(next) => {
                          if (next == null) return;
                          onUpdatePlan((d) => {
                            const target = d.rooms.find((x) => x.id === room.id);
                            if (target) target.h = next;
                          }, true);
                        }}
                      />
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="destructive-soft"
                    size="sm"
                    className="w-full"
                    onClick={onDeleteSelected}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Șterge încăperea
                  </Button>
                </div>
              );
            })()}

          {selected.type === 'wall' &&
            (() => {
              const wall = plan.walls.find((w) => w.id === selected.id);
              if (!wall) return null;
              return (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="evp-wall-thickness" className={fieldLabelClass}>
                      Grosime perete (px)
                    </Label>
                    <NumericDraftInput
                      key={`${wall.id}-thickness`}
                      id="evp-wall-thickness"
                      value={wall.thickness ?? 4}
                      min={2}
                      max={14}
                      step={1}
                      onCommit={(next) => {
                        if (next == null) return;
                        onUpdatePlan((d) => {
                          const target = d.walls.find((x) => x.id === wall.id);
                          if (target) target.thickness = next;
                        }, true);
                      }}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="destructive-soft"
                    size="sm"
                    className="w-full"
                    onClick={onDeleteSelected}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Șterge peretele
                  </Button>
                </div>
              );
            })()}

          {selected.type === 'pillar' &&
            (() => {
              const pillar = plan.pillars.find((p) => p.id === selected.id);
              if (!pillar) return null;
              return (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <Label htmlFor="evp-pillar-w" className={fieldLabelClass}>
                        Lățime (px)
                      </Label>
                      <NumericDraftInput
                        key={`${pillar.id}-w`}
                        id="evp-pillar-w"
                        value={pillar.w}
                        min={20}
                        max={CANVAS_WIDTH - 40}
                        step={20}
                        snap={snapToGrid}
                        onCommit={(next) => {
                          if (next == null) return;
                          onUpdatePlan((d) => {
                            const target = d.pillars.find((x) => x.id === pillar.id);
                            if (target) target.w = next;
                          }, true);
                        }}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="evp-pillar-h" className={fieldLabelClass}>
                        Înălțime (px)
                      </Label>
                      <NumericDraftInput
                        key={`${pillar.id}-h`}
                        id="evp-pillar-h"
                        value={pillar.h}
                        min={20}
                        max={CANVAS_HEIGHT - 40}
                        step={20}
                        snap={snapToGrid}
                        onCommit={(next) => {
                          if (next == null) return;
                          onUpdatePlan((d) => {
                            const target = d.pillars.find((x) => x.id === pillar.id);
                            if (target) target.h = next;
                          }, true);
                        }}
                      />
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="destructive-soft"
                    size="sm"
                    className="w-full"
                    onClick={onDeleteSelected}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Șterge stâlpul
                  </Button>
                </div>
              );
            })()}

          {selected.type === 'ramp' &&
            (() => {
              const ramp = plan.ramps.find((r) => r.id === selected.id);
              if (!ramp) return null;
              return (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="evp-ramp-label" className={fieldLabelClass}>
                      Etichetă
                    </Label>
                    <Input
                      id="evp-ramp-label"
                      type="text"
                      className="h-9"
                      value={ramp.label ?? ''}
                      placeholder="Ex: Rampă acces"
                      onChange={(e) =>
                        onUpdatePlan((d) => {
                          const target = d.ramps.find((x) => x.id === ramp.id);
                          if (target) target.label = e.target.value;
                        }, `ramp:${ramp.id}:label`)
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="evp-ramp-dir" className={fieldLabelClass}>
                      Direcție coborâre / urcare
                    </Label>
                    <NativeSelect
                      id="evp-ramp-dir"
                      size="sm"
                      className="h-9"
                      value={ramp.direction}
                      onChange={(e) =>
                        onUpdatePlan((d) => {
                          const target = d.ramps.find((x) => x.id === ramp.id);
                          if (target)
                            target.direction = Number(e.target.value) as EvacuationDirection;
                        }, true)
                      }
                    >
                      <NativeSelectOption value={0}>Sus (0°)</NativeSelectOption>
                      <NativeSelectOption value={90}>Dreapta (90°)</NativeSelectOption>
                      <NativeSelectOption value={180}>Jos (180°)</NativeSelectOption>
                      <NativeSelectOption value={270}>Stânga (270°)</NativeSelectOption>
                    </NativeSelect>
                  </div>
                  <Button
                    type="button"
                    variant="destructive-soft"
                    size="sm"
                    className="w-full"
                    onClick={onDeleteSelected}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Șterge rampa
                  </Button>
                </div>
              );
            })()}

          {selected.type === 'label' &&
            (() => {
              const lbl = plan.labels.find((l) => l.id === selected.id);
              if (!lbl) return null;
              return (
                <div className="space-y-3">
                  {lbl.kind === 'north_arrow' ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="evp-north-rot" className={fieldLabelClass}>
                        Orientare Nord
                      </Label>
                      <NativeSelect
                        id="evp-north-rot"
                        size="sm"
                        className="h-9"
                        value={lbl.rotation ?? 0}
                        onChange={(e) =>
                          onUpdatePlan((d) => {
                            const target = d.labels.find((x) => x.id === lbl.id);
                            if (target)
                              target.rotation = Number(e.target.value) as EvacuationDirection;
                          }, true)
                        }
                      >
                        <NativeSelectOption value={0}>Nord sus (0°)</NativeSelectOption>
                        <NativeSelectOption value={90}>Nord dreapta (90°)</NativeSelectOption>
                        <NativeSelectOption value={180}>Nord jos (180°)</NativeSelectOption>
                        <NativeSelectOption value={270}>Nord stânga (270°)</NativeSelectOption>
                      </NativeSelect>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="evp-lbl-text" className={fieldLabelClass}>
                          Text etichetă
                        </Label>
                        <Input
                          id="evp-lbl-text"
                          type="text"
                          className="h-9"
                          value={lbl.text}
                          onChange={(e) =>
                            onUpdatePlan((d) => {
                              const target = d.labels.find((x) => x.id === lbl.id);
                              if (target) target.text = e.target.value;
                            }, `label:${lbl.id}:text`)
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="evp-lbl-size" className={fieldLabelClass}>
                          Dimensiune text
                        </Label>
                        <NativeSelect
                          id="evp-lbl-size"
                          size="sm"
                          className="h-9"
                          value={lbl.size ?? 'md'}
                          onChange={(e) =>
                            onUpdatePlan((d) => {
                              const target = d.labels.find((x) => x.id === lbl.id);
                              if (target) target.size = e.target.value as EvacuationLabelSize;
                            }, true)
                          }
                        >
                          <NativeSelectOption value="sm">Mic</NativeSelectOption>
                          <NativeSelectOption value="md">Mediu</NativeSelectOption>
                          <NativeSelectOption value="lg">Mare</NativeSelectOption>
                        </NativeSelect>
                      </div>
                    </>
                  )}
                  <Button
                    type="button"
                    variant="destructive-soft"
                    size="sm"
                    className="w-full"
                    onClick={onDeleteSelected}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Șterge eticheta
                  </Button>
                </div>
              );
            })()}

          {selected.type === 'opening' &&
            (() => {
              const op = plan.openings.find((o) => o.id === selected.id);
              if (!op) return null;
              return (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="evp-opening-kind" className={fieldLabelClass}>
                      Tip deschidere
                    </Label>
                    <NativeSelect
                      id="evp-opening-kind"
                      size="sm"
                      className="h-9"
                      value={op.kind}
                      onChange={(e) =>
                        onUpdatePlan((d) => {
                          const target = d.openings.find((x) => x.id === op.id);
                          if (!target) return;
                          const nextKind = e.target.value as EvacuationOpeningKind;
                          target.kind = nextKind;
                          if (nextKind === 'window') target.isExit = false;
                          target.width = OPENING_STYLES[nextKind].defaultWidth;
                        }, true)
                      }
                    >
                      {Object.values(OPENING_STYLES).map((st) => (
                        <NativeSelectOption key={st.kind} value={st.kind}>
                          {st.labelRo}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="evp-opening-width" className={fieldLabelClass}>
                      Lățime (px)
                    </Label>
                    <NumericDraftInput
                      key={`${op.id}-width`}
                      id="evp-opening-width"
                      value={op.width}
                      min={OPENING_MIN_WIDTH}
                      max={OPENING_MAX_WIDTH}
                      step={4}
                      onCommit={(next) => {
                        if (next == null) return;
                        onUpdatePlan((d) => {
                          const target = d.openings.find((x) => x.id === op.id);
                          if (target) target.width = next;
                        }, true);
                      }}
                    />
                  </div>
                  {op.kind !== 'window' && (
                    <Label
                      htmlFor="evp-opening-exit"
                      className="cursor-pointer text-xs font-normal"
                    >
                      <Checkbox
                        id="evp-opening-exit"
                        checked={op.isExit}
                        onCheckedChange={(checked) =>
                          onUpdatePlan((d) => {
                            const target = d.openings.find((x) => x.id === op.id);
                            if (target) target.isExit = checked === true;
                          }, true)
                        }
                      />
                      <span>
                        Marchează ca <strong>Ieșire de urgență (verde)</strong>
                      </span>
                    </Label>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        onUpdatePlan((d) => {
                          const target = d.openings.find((x) => x.id === op.id);
                          if (target) target.orientation = target.orientation === 'h' ? 'v' : 'h';
                        }, true)
                      }
                    >
                      <RotateCw className="size-3.5" aria-hidden="true" />
                      Rotește 90°
                    </Button>
                    {(op.kind === 'single' || op.kind === 'double' || op.kind === 'fire_rated') && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          onUpdatePlan((d) => {
                            const target = d.openings.find((x) => x.id === op.id);
                            if (target) target.flipSwing = !target.flipSwing;
                          }, true)
                        }
                      >
                        Sens deschidere
                      </Button>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="destructive-soft"
                    size="sm"
                    className="w-full"
                    onClick={onDeleteSelected}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Șterge deschiderea
                  </Button>
                </div>
              );
            })()}

          {selected.type === 'route' &&
            (() => {
              const rt = plan.routes.find((r) => r.id === selected.id);
              if (!rt) return null;
              return (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="evp-route-kind" className={fieldLabelClass}>
                      Tip traseu
                    </Label>
                    <NativeSelect
                      id="evp-route-kind"
                      size="sm"
                      className="h-9"
                      value={rt.kind}
                      onChange={(e) =>
                        onUpdatePlan((d) => {
                          const target = d.routes.find((x) => x.id === rt.id);
                          if (target) target.kind = e.target.value as 'primary' | 'secondary';
                        }, true)
                      }
                    >
                      <NativeSelectOption value="primary">
                        Principal (linie verde continuă)
                      </NativeSelectOption>
                      <NativeSelectOption value="secondary">
                        Secundar / alternativ (linie punctată)
                      </NativeSelectOption>
                    </NativeSelect>
                  </div>
                  <Button
                    type="button"
                    variant="destructive-soft"
                    size="sm"
                    className="w-full"
                    onClick={onDeleteSelected}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Șterge traseul
                  </Button>
                </div>
              );
            })()}

          {selected.type === 'symbol' &&
            (() => {
              const sym = plan.symbols.find((s) => s.id === selected.id);
              if (!sym) return null;
              const def = SYMBOL_BY_KIND[sym.kind];
              return (
                <div className="space-y-3">
                  <div className="text-sm font-semibold text-foreground">
                    {def.labelRo}
                    {def.isoCode ? ` (${def.isoCode})` : ''}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="evp-sym-label" className={fieldLabelClass}>
                      Etichetă scurtă (ex: P6, H1, TEG)
                    </Label>
                    <Input
                      id="evp-sym-label"
                      type="text"
                      className="h-9"
                      value={sym.label ?? ''}
                      placeholder="Opțional"
                      onChange={(e) =>
                        onUpdatePlan((d) => {
                          const target = d.symbols.find((x) => x.id === sym.id);
                          if (target) target.label = e.target.value;
                        }, `symbol:${sym.id}:label`)
                      }
                    />
                  </div>
                  <Button
                    type="button"
                    variant="destructive-soft"
                    size="sm"
                    className="w-full"
                    onClick={onDeleteSelected}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Șterge simbolul
                  </Button>
                </div>
              );
            })()}

          {selected.type === 'pin' &&
            (() => {
              const pin = plan.postingPoints.find((p) => p.id === selected.id);
              if (!pin) return null;
              return (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="evp-pin-label" className={fieldLabelClass}>
                      Nume loc de afișare
                    </Label>
                    <Input
                      id="evp-pin-label"
                      type="text"
                      className="h-9"
                      value={pin.label}
                      onChange={(e) =>
                        onUpdatePlan((d) => {
                          const target = d.postingPoints.find((x) => x.id === pin.id);
                          if (target) target.label = e.target.value;
                        }, `pin:${pin.id}:label`)
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="evp-pin-facing" className={fieldLabelClass}>
                      Direcția privitorului (cu fața la perete)
                    </Label>
                    <NativeSelect
                      id="evp-pin-facing"
                      size="sm"
                      className="h-9"
                      value={pin.facing}
                      onChange={(e) =>
                        onUpdatePlan((d) => {
                          const target = d.postingPoints.find((x) => x.id === pin.id);
                          if (target) target.facing = Number(e.target.value) as EvacuationDirection;
                        }, true)
                      }
                    >
                      {evacuationDirections.map((deg) => (
                        <NativeSelectOption key={deg} value={deg}>
                          {facingDirectionLabel(deg)}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    La tipar, harta se rotește automat cu{' '}
                    <strong className="text-foreground">
                      {posterRotationForFacing(pin.facing)}°
                    </strong>{' '}
                    ca stânga și dreapta de pe foaie să corespundă clădirii (SR ISO 23601).
                  </p>
                  <Button
                    type="button"
                    variant="destructive-soft"
                    size="sm"
                    className="w-full"
                    onClick={onDeleteSelected}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Șterge punctul de afișare
                  </Button>
                </div>
              );
            })()}
        </div>
      </aside>
    );
  }

  const m = plan.meta;
  const instructionStyle: EvacuationInstructionStyle = m.instructionStyle ?? 'detailed';

  return (
    <aside
      data-testid="evacuation-inspector-panel"
      aria-label="Detaliile planului"
      className={cn(
        'flex min-h-0 flex-col bg-card',
        inSheet ? 'w-full' : 'hidden w-[316px] shrink-0 border-l border-border md:flex'
      )}
    >
      {panelHeader}

      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-3.5">
        <div>
          <button
            type="button"
            data-testid="evacuation-checks-summary"
            aria-expanded={checksOpen}
            onClick={() => setChecksOpen((open) => !open)}
            className={cn(
              'flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
              issueCount === 0
                ? 'border-success-border bg-success text-success-foreground hover:bg-success/80'
                : 'border-warning-border bg-warning text-warning-foreground hover:bg-warning/80'
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {issueCount === 0 ? (
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              )}
              <span className="leading-snug">
                {issueCount === 0
                  ? `Planul trece toate cele ${checks.length} verificări — OMAI 163/2007 & SR ISO 23601`
                  : `${issueCount} ${issueCount === 1 ? 'verificare necesită atenție' : 'verificări necesită atenție'} — OMAI 163/2007 & SR ISO 23601`}
              </span>
            </span>
            <ChevronDown
              className={cn('size-4 shrink-0 transition-transform', checksOpen && 'rotate-180')}
              aria-hidden="true"
            />
          </button>

          {checksOpen && (
            <div className="mt-2 space-y-1.5" data-testid="evacuation-checks-list">
              {checks.map((c) => (
                <div
                  key={c.id}
                  className={cn(
                    'flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-xs',
                    c.level === 'ok' && 'border-success-border bg-success text-success-foreground',
                    c.level === 'warn' &&
                      'border-warning-border bg-warning text-warning-foreground',
                    c.level === 'error' &&
                      'border-destructive-border bg-destructive-soft text-destructive-foreground'
                  )}
                >
                  <span className="mt-0.5 shrink-0">
                    {c.level === 'ok' ? (
                      <Check className="size-3.5" aria-hidden="true" />
                    ) : c.level === 'warn' ? (
                      <AlertTriangle className="size-3.5" aria-hidden="true" />
                    ) : (
                      <X className="size-3.5" aria-hidden="true" />
                    )}
                  </span>
                  <span>{c.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-section-tab-foreground">
            <span>Puncte de afișare („Vă aflați aici”)</span>
            <span className="font-semibold text-foreground tabular-nums">
              {plan.postingPoints.length}
            </span>
          </div>
          {plan.postingPoints.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Folosește unealta „Punct Vă aflați aici” din panoul Elemente pentru a marca peretele
              unde va fi afișat planul.
            </p>
          ) : (
            <div className="space-y-1">
              {plan.postingPoints.map((pin) => {
                const isActive = activePinId === pin.id;
                const rot = posterRotationForFacing(pin.facing);
                return (
                  <div
                    key={pin.id}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors',
                      isActive
                        ? 'border-primary/40 bg-info/60 text-foreground'
                        : 'border-border bg-card text-foreground hover:bg-secondary/60'
                    )}
                  >
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none"
                      onClick={() => {
                        onFocusPin(pin.id);
                        if (view === 'edit') onSelect({ type: 'pin', id: pin.id });
                      }}
                    >
                      <span
                        className="size-2.5 shrink-0 rounded-full bg-[#005eb8]"
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium">{pin.label}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">{rot}°</span>
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      title="Rotește cu 90°"
                      aria-label={`Rotește ${pin.label} cu 90°`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdatePlan((d) => {
                          const target = d.postingPoints.find((x) => x.id === pin.id);
                          if (target) {
                            target.facing = ((target.facing + 90) % 360) as EvacuationDirection;
                          }
                        }, true);
                      }}
                    >
                      <RotateCw className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <Separator />

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-format" className={fieldLabelClass}>
              Format tipar
            </Label>
            <NativeSelect
              id="evp-meta-format"
              size="sm"
              className="h-9"
              value={m.paperFormat}
              onChange={(e) =>
                updateMeta('paperFormat', e.target.value as EvacuationPaperFormat, true)
              }
            >
              <NativeSelectOption value="A3">A3 peisaj — holuri și niveluri</NativeSelectOption>
              <NativeSelectOption value="A4">
                A4 portret — camere de cazare și încăperi
              </NativeSelectOption>
              <NativeSelectOption value="A4_landscape">A4 peisaj</NativeSelectOption>
            </NativeSelect>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-layout" className={fieldLabelClass}>
              Model afiș
            </Label>
            <NativeSelect
              id="evp-meta-layout"
              size="sm"
              className="h-9"
              value={m.layout}
              onChange={(e) => updateMeta('layout', e.target.value as EvacuationPosterLayout, true)}
            >
              <NativeSelectOption value="romanian_3col">
                Cadru românesc, 3 coloane
              </NativeSelectOption>
              <NativeSelectOption value="iso_23601">SR ISO 23601</NativeSelectOption>
              <NativeSelectOption value="pvc_insert">Doar schița (PVC)</NativeSelectOption>
            </NativeSelect>
          </div>

          <div className="space-y-1.5">
            <span className={fieldLabelClass}>Text instrucțiuni</span>
            <div
              role="group"
              aria-label="Text instrucțiuni"
              className="grid grid-cols-2 rounded-md border border-border bg-secondary p-0.5"
            >
              {(
                [
                  { id: 'detailed', label: 'Detaliat' },
                  { id: 'concise', label: 'Scurt' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={instructionStyle === opt.id}
                  onClick={() => updateMeta('instructionStyle', opt.id, true)}
                  className={cn(
                    'rounded-sm px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    instructionStyle === opt.id
                      ? 'bg-card font-semibold text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <Label htmlFor="evp-meta-bilingual" className="cursor-pointer text-xs font-normal">
            <Checkbox
              id="evp-meta-bilingual"
              checked={m.bilingual}
              onCheckedChange={(checked) => updateMeta('bilingual', checked === true, true)}
            />
            <span>Afiș bilingv (română și engleză)</span>
          </Label>

          <Separator />

          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-company" className={fieldLabelClass}>
              Denumire firmă / obiectiv
            </Label>
            <Input
              id="evp-meta-company"
              type="text"
              className="h-9"
              value={m.companyName}
              placeholder="Ex: S.C. EXEMPLU S.R.L."
              onChange={(e) => updateMeta('companyName', e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-level" className={fieldLabelClass}>
              Nivel / încăpere
            </Label>
            <Input
              id="evp-meta-level"
              type="text"
              className="h-9"
              value={m.levelTitle}
              placeholder="Ex: PARTER, ETAJ 1, CAMERA 104"
              onChange={(e) => updateMeta('levelTitle', e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-workplace" className={fieldLabelClass}>
              Punct de lucru
            </Label>
            <Input
              id="evp-meta-workplace"
              type="text"
              className="h-9"
              value={m.workplaceName}
              placeholder="Ex: Sediu administrativ"
              onChange={(e) => updateMeta('workplaceName', e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-address" className={fieldLabelClass}>
              Adresă punct de lucru
            </Label>
            <Input
              id="evp-meta-address"
              type="text"
              className="h-9"
              value={m.workplaceAddress}
              placeholder="Ex: Str. Avram Iancu nr. 14, Cluj-Napoca"
              onChange={(e) => updateMeta('workplaceAddress', e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-assembly" className={fieldLabelClass}>
              Punct de adunare exterior
            </Label>
            <Textarea
              id="evp-meta-assembly"
              rows={2}
              className="min-h-14 resize-none text-sm md:text-sm"
              value={m.assemblyPoint}
              placeholder="Ex: Parcarea din fața clădirii"
              onChange={(e) => updateMeta('assemblyPoint', e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 items-end gap-2.5">
            <div className="space-y-1.5">
              <Label
                htmlFor="evp-meta-occupancy"
                className={cn(fieldLabelClass, 'whitespace-nowrap')}
              >
                Capacitate maximă
              </Label>
              <div className="relative">
                <NumericDraftInput
                  id="evp-meta-occupancy"
                  value={m.maxOccupancy}
                  min={1}
                  max={MAX_OCCUPANCY}
                  step={1}
                  allowEmpty
                  snap={Math.floor}
                  className="pr-11"
                  onCommit={(next) => updateMeta('maxOccupancy', next, true)}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground"
                >
                  pers.
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="evp-meta-date" className={cn(fieldLabelClass, 'whitespace-nowrap')}>
                Data
              </Label>
              <Input
                id="evp-meta-date"
                type="text"
                className="h-9"
                value={m.date}
                placeholder="zz.ll.aaaa"
                onChange={(e) => updateMeta('date', e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-drafted" className={fieldLabelClass}>
              Întocmit (opțional)
            </Label>
            <Input
              id="evp-meta-drafted"
              type="text"
              className="h-9"
              value={m.draftedBy}
              placeholder="Numele persoanei care a întocmit planul"
              onChange={(e) => updateMeta('draftedBy', e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-approved" className={fieldLabelClass}>
              Aprobat (reprezentant legal)
            </Label>
            <Input
              id="evp-meta-approved"
              type="text"
              className="h-9"
              value={m.approvedBy}
              placeholder="Ex: Elena Ionescu (Administrator)"
              onChange={(e) => updateMeta('approvedBy', e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-nolift" className={fieldLabelClass}>
              Interdicție folosire lift
            </Label>
            <NativeSelect
              id="evp-meta-nolift"
              size="sm"
              className="h-9"
              value={m.liftProhibition}
              onChange={(e) =>
                updateMeta('liftProhibition', e.target.value as EvacuationLiftProhibitionMode, true)
              }
            >
              <NativeSelectOption value="auto">
                Automat (dacă există lift pe plan)
              </NativeSelectOption>
              <NativeSelectOption value="always">Afișează mereu</NativeSelectOption>
              <NativeSelectOption value="never">Ascunde</NativeSelectOption>
            </NativeSelect>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="evp-meta-smoking" className={fieldLabelClass}>
              Reglementarea fumatului
            </Label>
            <NativeSelect
              id="evp-meta-smoking"
              size="sm"
              className="h-9"
              value={m.smokingRule}
              onChange={(e) =>
                updateMeta('smokingRule', e.target.value as EvacuationSmokingRule, true)
              }
            >
              <NativeSelectOption value="designated_places">
                Permis numai în locuri amenajate
              </NativeSelectOption>
              <NativeSelectOption value="forbidden_everywhere">
                Interzis în toate spațiile unității
              </NativeSelectOption>
            </NativeSelect>
          </div>
        </div>
      </div>
    </aside>
  );
}
