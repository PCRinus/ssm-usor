import './editor.css';

import { Download, HelpCircle, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { clamp } from '../geometry';
import { exportEvacuationPlanPdf } from '../pdf';
import {
  CANVAS_GRID,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  cloneEvacuationPlan,
  type EvacuationDirection,
  type EvacuationPlanScene,
} from '../schema';
import { createStarterPlan, STARTER_TEMPLATE_LIST, type StarterTemplateId } from '../templates';
import { Canvas } from './Canvas';
import { Inspector } from './Inspector';
import { Palette } from './Palette';
import { PrintPreview } from './PrintPreview';
import { ShortcutsPopover } from './ShortcutsPopover';
import {
  buildPdfFilename,
  createElementId,
  detectIsMac,
  type EditorTool,
  type EditorView,
  type EvacuationPlanEditorProps,
  type PlanHistoryMode,
  type SelectionRef,
  type TraceUnderlayState,
} from './types';

interface ClipboardState {
  type: SelectionRef['type'];
  data: unknown;
  pasteCount: number;
}

const MAX_HISTORY = 40;
const TEXT_HISTORY_BURST_MS = 800;

interface HistoryState {
  past: EvacuationPlanScene[];
  future: EvacuationPlanScene[];
}

export function EvacuationPlanEditor({
  value,
  onChange,
  inventory,
  maxPostingPointsForExport,
  colophonText,
  statusText,
  banner,
  headerExtra,
  onReset,
  onExportPdf,
  className,
}: EvacuationPlanEditorProps) {
  const [view, setView] = useState<EditorView>('edit');
  const [tool, setTool] = useState<EditorTool>({ kind: 'select' });
  const [selected, setSelected] = useState<SelectionRef | null>(null);
  const [activePinId, setActivePinId] = useState<string | null>(value.postingPoints[0]?.id ?? null);
  const [placeOrientation, setPlaceOrientation] = useState<'h' | 'v'>('h');
  const [placeFacing, setPlaceFacing] = useState<EvacuationDirection>(0);
  const [trace, setTrace] = useState<TraceUnderlayState>({
    dataUrl: null,
    opacity: 0.3,
    visible: true,
  });
  const [historyState, setHistoryState] = useState<HistoryState>({ past: [], future: [] });
  const historyRef = useRef<HistoryState>({ past: [], future: [] });
  const textBurstRef = useRef<{
    key: string | null;
    timer: ReturnType<typeof setTimeout> | null;
  }>({ key: null, timer: null });
  const [clipboard, setClipboard] = useState<ClipboardState | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const isMac = detectIsMac();
  const modLabel = isMac ? '⌘' : 'Ctrl+';

  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 1900);
  }, []);

  const resetTextBurst = useCallback(() => {
    if (textBurstRef.current.timer) {
      clearTimeout(textBurstRef.current.timer);
      textBurstRef.current.timer = null;
    }
    textBurstRef.current.key = null;
  }, []);

  useEffect(() => {
    const burst = textBurstRef.current;
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (burst.timer) clearTimeout(burst.timer);
    };
  }, []);

  const pushHistory = useCallback(() => {
    resetTextBurst();
    const snapshot = cloneEvacuationPlan(valueRef.current);
    const nextHistory: HistoryState = {
      past: [...historyRef.current.past.slice(-(MAX_HISTORY - 1)), snapshot],
      future: [],
    };
    historyRef.current = nextHistory;
    setHistoryState(nextHistory);
  }, [resetTextBurst]);

  const updatePlan = useCallback(
    (updater: (draft: EvacuationPlanScene) => void, recordHistory: PlanHistoryMode = false) => {
      if (recordHistory === true) {
        pushHistory();
      } else if (typeof recordHistory === 'string') {
        if (textBurstRef.current.key !== recordHistory) {
          const snapshot = cloneEvacuationPlan(valueRef.current);
          const nextHistory: HistoryState = {
            past: [...historyRef.current.past.slice(-(MAX_HISTORY - 1)), snapshot],
            future: [],
          };
          historyRef.current = nextHistory;
          setHistoryState(nextHistory);
          textBurstRef.current.key = recordHistory;
        } else if (historyRef.current.future.length > 0) {
          const nextHistory: HistoryState = {
            past: historyRef.current.past,
            future: [],
          };
          historyRef.current = nextHistory;
          setHistoryState(nextHistory);
        }
        if (textBurstRef.current.timer) clearTimeout(textBurstRef.current.timer);
        textBurstRef.current.timer = setTimeout(() => {
          textBurstRef.current.key = null;
          textBurstRef.current.timer = null;
        }, TEXT_HISTORY_BURST_MS);
      }
      const next = cloneEvacuationPlan(valueRef.current);
      updater(next);
      valueRef.current = next;
      onChange(next);
    },
    [onChange, pushHistory]
  );

  const undo = useCallback(() => {
    resetTextBurst();
    const current = historyRef.current;
    if (current.past.length === 0) return;
    const previous = current.past[current.past.length - 1];
    if (!previous) return;
    const nextHistory: HistoryState = {
      past: current.past.slice(0, -1),
      future: [...current.future, cloneEvacuationPlan(valueRef.current)],
    };
    historyRef.current = nextHistory;
    setHistoryState(nextHistory);
    valueRef.current = previous;
    onChange(previous);
    setSelected(null);
  }, [onChange, resetTextBurst]);

  const redo = useCallback(() => {
    resetTextBurst();
    const current = historyRef.current;
    if (current.future.length === 0) return;
    const next = current.future[current.future.length - 1];
    if (!next) return;
    const nextHistory: HistoryState = {
      past: [...current.past, cloneEvacuationPlan(valueRef.current)],
      future: current.future.slice(0, -1),
    };
    historyRef.current = nextHistory;
    setHistoryState(nextHistory);
    valueRef.current = next;
    onChange(next);
    setSelected(null);
  }, [onChange, resetTextBurst]);

  const getSelectedObject = useCallback(
    (plan: EvacuationPlanScene, sel: SelectionRef | null): unknown => {
      if (!sel) return null;
      switch (sel.type) {
        case 'room':
          return plan.rooms.find((x) => x.id === sel.id) ?? null;
        case 'wall':
          return plan.walls.find((x) => x.id === sel.id) ?? null;
        case 'pillar':
          return plan.pillars.find((x) => x.id === sel.id) ?? null;
        case 'ramp':
          return plan.ramps.find((x) => x.id === sel.id) ?? null;
        case 'label':
          return plan.labels.find((x) => x.id === sel.id) ?? null;
        case 'opening':
          return plan.openings.find((x) => x.id === sel.id) ?? null;
        case 'route':
          return plan.routes.find((x) => x.id === sel.id) ?? null;
        case 'symbol':
          return plan.symbols.find((x) => x.id === sel.id) ?? null;
        case 'pin':
          return plan.postingPoints.find((x) => x.id === sel.id) ?? null;
      }
    },
    []
  );

  const insertClonedObject = useCallback(
    (type: SelectionRef['type'], rawObj: unknown, offset: number, toastMsg: string) => {
      const copy = structuredClone(rawObj) as Record<string, unknown>;
      const prefixMap: Record<SelectionRef['type'], string> = {
        room: 'r',
        wall: 'w',
        pillar: 'pl',
        ramp: 'rm',
        label: 'lb',
        opening: 'd',
        route: 'rt',
        symbol: 's',
        pin: 'p',
      };
      const newId = createElementId(prefixMap[type]);
      copy.id = newId;

      if (type === 'symbol') {
        delete copy.linkedInventoryId;
        delete copy.linkedInventoryKind;
      } else if (type === 'pin' && typeof copy.label === 'string') {
        copy.label = `${copy.label} (copie)`;
      }

      if (type === 'route' && Array.isArray(copy.points)) {
        copy.points = (copy.points as { x: number; y: number }[]).map((p) => ({
          x: clamp(p.x + offset, 20, CANVAS_WIDTH - 20),
          y: clamp(p.y + offset, 20, CANVAS_HEIGHT - 20),
        }));
      } else if (type === 'wall') {
        copy.x1 = clamp(Number(copy.x1) + offset, 20, CANVAS_WIDTH - 20);
        copy.y1 = clamp(Number(copy.y1) + offset, 20, CANVAS_HEIGHT - 20);
        copy.x2 = clamp(Number(copy.x2) + offset, 20, CANVAS_WIDTH - 20);
        copy.y2 = clamp(Number(copy.y2) + offset, 20, CANVAS_HEIGHT - 20);
      } else {
        const w = typeof copy.w === 'number' ? copy.w : 20;
        const h = typeof copy.h === 'number' ? copy.h : 20;
        copy.x = clamp(Number(copy.x) + offset, 20, CANVAS_WIDTH - w - 20);
        copy.y = clamp(Number(copy.y) + offset, 20, CANVAS_HEIGHT - h - 20);
      }

      updatePlan((draft) => {
        switch (type) {
          case 'room':
            draft.rooms.push(copy as EvacuationPlanScene['rooms'][number]);
            break;
          case 'wall':
            draft.walls.push(copy as EvacuationPlanScene['walls'][number]);
            break;
          case 'pillar':
            draft.pillars.push(copy as EvacuationPlanScene['pillars'][number]);
            break;
          case 'ramp':
            draft.ramps.push(copy as EvacuationPlanScene['ramps'][number]);
            break;
          case 'label':
            draft.labels.push(copy as EvacuationPlanScene['labels'][number]);
            break;
          case 'opening':
            draft.openings.push(copy as EvacuationPlanScene['openings'][number]);
            break;
          case 'route':
            draft.routes.push(copy as EvacuationPlanScene['routes'][number]);
            break;
          case 'symbol':
            draft.symbols.push(copy as EvacuationPlanScene['symbols'][number]);
            break;
          case 'pin':
            draft.postingPoints.push(copy as EvacuationPlanScene['postingPoints'][number]);
            break;
        }
      }, true);

      setSelected({ type, id: newId });
      if (type === 'pin') setActivePinId(newId);
      showToast(toastMsg);
    },
    [showToast, updatePlan]
  );

  const deleteSelected = useCallback(() => {
    if (!selected) return;
    const sel = selected;
    updatePlan((draft) => {
      switch (sel.type) {
        case 'room':
          draft.rooms = draft.rooms.filter((x) => x.id !== sel.id);
          break;
        case 'wall':
          draft.walls = draft.walls.filter((x) => x.id !== sel.id);
          break;
        case 'pillar':
          draft.pillars = draft.pillars.filter((x) => x.id !== sel.id);
          break;
        case 'ramp':
          draft.ramps = draft.ramps.filter((x) => x.id !== sel.id);
          break;
        case 'label':
          draft.labels = draft.labels.filter((x) => x.id !== sel.id);
          break;
        case 'opening':
          draft.openings = draft.openings.filter((x) => x.id !== sel.id);
          break;
        case 'route':
          draft.routes = draft.routes.filter((x) => x.id !== sel.id);
          break;
        case 'symbol':
          draft.symbols = draft.symbols.filter((x) => x.id !== sel.id);
          break;
        case 'pin':
          draft.postingPoints = draft.postingPoints.filter((x) => x.id !== sel.id);
          break;
      }
    }, true);
    setSelected(null);
  }, [selected, updatePlan]);

  const copySelected = useCallback(() => {
    const obj = getSelectedObject(valueRef.current, selected);
    if (!obj || !selected) return;
    setClipboard({ type: selected.type, data: structuredClone(obj), pasteCount: 0 });
    showToast(`Copiat (${modLabel}V pentru lipire)`);
  }, [getSelectedObject, modLabel, selected, showToast]);

  const pasteClipboard = useCallback(() => {
    if (!clipboard) return;
    const nextCount = clipboard.pasteCount + 1;
    setClipboard({ ...clipboard, pasteCount: nextCount });
    insertClonedObject(clipboard.type, clipboard.data, nextCount * CANVAS_GRID, 'Element lipit');
  }, [clipboard, insertClonedObject]);

  const duplicateSelected = useCallback(() => {
    const obj = getSelectedObject(valueRef.current, selected);
    if (!obj || !selected) return;
    insertClonedObject(selected.type, obj, CANVAS_GRID, 'Element duplicat');
  }, [getSelectedObject, insertClonedObject, selected]);

  const rotateSelected = useCallback(() => {
    if (!selected) return;
    if (selected.type === 'opening') {
      updatePlan((draft) => {
        const op = draft.openings.find((o) => o.id === selected.id);
        if (op) op.orientation = op.orientation === 'h' ? 'v' : 'h';
      }, true);
    } else if (selected.type === 'pin') {
      updatePlan((draft) => {
        const pin = draft.postingPoints.find((p) => p.id === selected.id);
        if (pin) pin.facing = ((pin.facing + 90) % 360) as EvacuationDirection;
      }, true);
    } else if (selected.type === 'ramp') {
      updatePlan((draft) => {
        const ramp = draft.ramps.find((r) => r.id === selected.id);
        if (ramp) ramp.direction = ((ramp.direction + 90) % 360) as EvacuationDirection;
      }, true);
    } else if (selected.type === 'label') {
      updatePlan((draft) => {
        const lbl = draft.labels.find((l) => l.id === selected.id);
        if (lbl && lbl.kind === 'north_arrow') {
          lbl.rotation = (((lbl.rotation ?? 0) + 90) % 360) as EvacuationDirection;
        }
      }, true);
    }
  }, [selected, updatePlan]);

  const nudgeSelected = useCallback(
    (dx: number, dy: number) => {
      if (!selected) return;
      const sel = selected;
      updatePlan((draft) => {
        if (sel.type === 'route') {
          const rt = draft.routes.find((r) => r.id === sel.id);
          if (rt) {
            rt.points = rt.points.map((p) => ({
              x: clamp(p.x + dx, 20, CANVAS_WIDTH - 20),
              y: clamp(p.y + dy, 20, CANVAS_HEIGHT - 20),
            }));
          }
        } else if (sel.type === 'wall') {
          const w = draft.walls.find((x) => x.id === sel.id);
          if (w) {
            w.x1 = clamp(w.x1 + dx, 20, CANVAS_WIDTH - 20);
            w.y1 = clamp(w.y1 + dy, 20, CANVAS_HEIGHT - 20);
            w.x2 = clamp(w.x2 + dx, 20, CANVAS_WIDTH - 20);
            w.y2 = clamp(w.y2 + dy, 20, CANVAS_HEIGHT - 20);
          }
        } else {
          const item =
            sel.type === 'room'
              ? draft.rooms.find((x) => x.id === sel.id)
              : sel.type === 'pillar'
                ? draft.pillars.find((x) => x.id === sel.id)
                : sel.type === 'ramp'
                  ? draft.ramps.find((x) => x.id === sel.id)
                  : sel.type === 'opening'
                    ? draft.openings.find((x) => x.id === sel.id)
                    : sel.type === 'symbol'
                      ? draft.symbols.find((x) => x.id === sel.id)
                      : sel.type === 'label'
                        ? draft.labels.find((x) => x.id === sel.id)
                        : draft.postingPoints.find((x) => x.id === sel.id);
          if (item) {
            const w = 'w' in item ? item.w : 20;
            const h = 'h' in item ? item.h : 20;
            item.x = clamp(item.x + dx, 20, CANVAS_WIDTH - w - 20);
            item.y = clamp(item.y + dy, 20, CANVAS_HEIGHT - h - 20);
          }
        }
      }, true);
    },
    [selected, updatePlan]
  );

  const handleDownloadPdf = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const pdfBytes = await exportEvacuationPlanPdf(valueRef.current, {
        maxPostingPoints: maxPostingPointsForExport,
        colophonText,
      });
      const filename = buildPdfFilename(valueRef.current);
      if (onExportPdf) {
        onExportPdf(pdfBytes, filename);
      } else {
        const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      }
      showToast('PDF descărcat');
    } catch (error) {
      showToast(
        error instanceof Error
          ? `Eroare la generarea PDF: ${error.message}`
          : 'Nu s-a putut genera PDF-ul.'
      );
    } finally {
      setIsExporting(false);
    }
  }, [colophonText, isExporting, maxPostingPointsForExport, onExportPdf, showToast]);

  useEffect(() => {
    const onPointerDown = (e: globalThis.PointerEvent) => {
      const target = e.target as Element | null;
      if (!target?.closest('.evp-ctx-menu')) setCtxMenu(null);
      if (
        !target?.closest('.evp-shortcuts-popover') &&
        !target?.closest('[data-evp-shortcuts-trigger]')
      ) {
        setShortcutsOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const mod = isMac ? e.metaKey : e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === 'c' && view === 'edit' && selected) {
        e.preventDefault();
        copySelected();
        return;
      }
      if (mod && key === 'v' && view === 'edit' && clipboard) {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      if (mod && key === 'd' && view === 'edit' && selected) {
        e.preventDefault();
        duplicateSelected();
        return;
      }
      if (e.key === 'Escape') {
        setCtxMenu(null);
        setShortcutsOpen(false);
        setTool({ kind: 'select' });
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && view === 'edit' && selected) {
        e.preventDefault();
        deleteSelected();
        return;
      }
      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        view === 'edit' &&
        selected &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        nudgeSelected(
          e.key === 'ArrowLeft' ? -CANVAS_GRID : e.key === 'ArrowRight' ? CANVAS_GRID : 0,
          e.key === 'ArrowUp' ? -CANVAS_GRID : e.key === 'ArrowDown' ? CANVAS_GRID : 0
        );
        return;
      }
      if (key === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey && view === 'edit') {
        if (tool.kind === 'opening') {
          setPlaceOrientation((o) => (o === 'h' ? 'v' : 'h'));
          return;
        }
        if (
          tool.kind === 'pin' ||
          tool.kind === 'ramp' ||
          (tool.kind === 'label' && tool.labelKind === 'north_arrow')
        ) {
          setPlaceFacing((f) => ((f + 90) % 360) as EvacuationDirection);
          return;
        }
        rotateSelected();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    clipboard,
    copySelected,
    deleteSelected,
    duplicateSelected,
    isMac,
    nudgeSelected,
    pasteClipboard,
    redo,
    rotateSelected,
    selected,
    tool,
    undo,
    view,
  ]);

  const canRotateSelected =
    selected?.type === 'opening' ||
    selected?.type === 'pin' ||
    selected?.type === 'ramp' ||
    (selected?.type === 'label' &&
      value.labels.find((l) => l.id === selected.id)?.kind === 'north_arrow');

  return (
    <div className={`evp-root ${className ?? ''}`}>
      {banner}

      <div className="evp-topbar">
        <div className="evp-topbar-group">
          <div className="evp-seg" role="tablist" aria-label="Mod de vizualizare">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'edit'}
              className={view === 'edit' ? 'active' : ''}
              onClick={() => setView('edit')}
            >
              Editare schiță
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'preview'}
              className={view === 'preview' ? 'active' : ''}
              onClick={() => setView('preview')}
            >
              Previzualizare tipar (A3 / A4)
            </button>
          </div>

          <select
            className="evp-select"
            aria-label="Încarcă un șablon de pornire"
            defaultValue=""
            onChange={(e) => {
              const id = e.target.value as StarterTemplateId | '';
              if (!id) return;
              pushHistory();
              const starter = createStarterPlan(id);
              valueRef.current = starter;
              onChange(starter);
              setSelected(null);
              setActivePinId(starter.postingPoints[0]?.id ?? null);
              e.target.value = '';
              showToast('Șablon încărcat');
            }}
          >
            <option value="">Încarcă șablon…</option>
            {STARTER_TEMPLATE_LIST.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name}
              </option>
            ))}
          </select>

          {statusText && <span className="evp-status-pill">{statusText}</span>}
        </div>

        <div className="evp-topbar-group">
          <button
            type="button"
            className="evp-btn"
            disabled={historyState.past.length === 0}
            onClick={undo}
            title={`Anulează (${modLabel}Z)`}
          >
            <Undo2 size={14} aria-hidden="true" />
            Anulează <span className="evp-kbd">{modLabel}Z</span>
          </button>
          <button
            type="button"
            className="evp-btn"
            disabled={historyState.future.length === 0}
            onClick={redo}
            title={`Refă (${modLabel}⇧Z)`}
          >
            <Redo2 size={14} aria-hidden="true" />
            Refă <span className="evp-kbd">{modLabel}⇧Z</span>
          </button>

          <button
            type="button"
            className="evp-btn"
            data-evp-shortcuts-trigger
            aria-expanded={shortcutsOpen}
            aria-label="Scurtături de tastatură"
            onClick={() => setShortcutsOpen((open) => !open)}
          >
            <HelpCircle size={14} aria-hidden="true" />
            Scurtături
          </button>

          {onReset && (
            <button type="button" className="evp-btn" onClick={onReset}>
              <RotateCcw size={13} aria-hidden="true" />
              Resetează planul
            </button>
          )}

          {headerExtra}

          <button
            type="button"
            className="evp-btn evp-btn-primary"
            disabled={isExporting}
            onClick={handleDownloadPdf}
          >
            <Download size={14} aria-hidden="true" />
            {isExporting ? 'Se generează PDF…' : 'Descarcă PDF'}
          </button>
        </div>
      </div>

      <div className={`evp-workspace ${view === 'preview' ? 'preview-mode' : ''}`}>
        {view === 'edit' && (
          <Palette
            tool={tool}
            onSelectTool={setTool}
            plan={value}
            inventory={inventory}
            trace={trace}
            onTraceChange={setTrace}
          />
        )}

        {view === 'edit' ? (
          <Canvas
            plan={value}
            tool={tool}
            selected={selected}
            placeOrientation={placeOrientation}
            placeFacing={placeFacing}
            trace={trace}
            onSelect={setSelected}
            onFocusPin={setActivePinId}
            onSelectTool={setTool}
            onPushHistory={pushHistory}
            onUpdatePlan={updatePlan}
            onOpenContextMenu={(x, y) => setCtxMenu({ x, y })}
            onToast={showToast}
          />
        ) : (
          <PrintPreview
            plan={value}
            activePinId={activePinId}
            onSelectPin={setActivePinId}
            onChangeLayout={(layout) =>
              updatePlan((d) => {
                d.meta.layout = layout;
              }, true)
            }
            onChangeFormat={(paperFormat) =>
              updatePlan((d) => {
                d.meta.paperFormat = paperFormat;
              }, true)
            }
            onChangeBilingual={(bilingual) =>
              updatePlan((d) => {
                d.meta.bilingual = bilingual;
              }, true)
            }
            onDownloadPdf={handleDownloadPdf}
            isExporting={isExporting}
            maxPostingPointsForExport={maxPostingPointsForExport}
            colophonText={colophonText}
          />
        )}

        <Inspector
          plan={value}
          view={view}
          selected={selected}
          activePinId={activePinId}
          inventory={inventory}
          onDeselect={() => setSelected(null)}
          onSelect={setSelected}
          onFocusPin={setActivePinId}
          onDeleteSelected={deleteSelected}
          onUpdatePlan={updatePlan}
        />
      </div>

      {shortcutsOpen && <ShortcutsPopover isMac={isMac} />}

      {ctxMenu && (
        <div
          className="evp-ctx-menu"
          style={{
            left: Math.min(
              ctxMenu.x,
              typeof window !== 'undefined' ? window.innerWidth - 210 : ctxMenu.x
            ),
            top: Math.min(
              ctxMenu.y,
              typeof window !== 'undefined' ? window.innerHeight - 190 : ctxMenu.y
            ),
          }}
          role="menu"
        >
          <button
            type="button"
            className="evp-ctx-item"
            disabled={!selected}
            onClick={() => {
              setCtxMenu(null);
              duplicateSelected();
            }}
          >
            <span>Duplică</span>
            <span className="evp-kbd">{modLabel}D</span>
          </button>
          <button
            type="button"
            className="evp-ctx-item"
            disabled={!selected}
            onClick={() => {
              setCtxMenu(null);
              copySelected();
            }}
          >
            <span>Copiază</span>
            <span className="evp-kbd">{modLabel}C</span>
          </button>
          <button
            type="button"
            className="evp-ctx-item"
            disabled={!clipboard}
            onClick={() => {
              setCtxMenu(null);
              pasteClipboard();
            }}
          >
            <span>Lipește</span>
            <span className="evp-kbd">{modLabel}V</span>
          </button>
          {canRotateSelected && (
            <button
              type="button"
              className="evp-ctx-item"
              onClick={() => {
                setCtxMenu(null);
                rotateSelected();
              }}
            >
              <span>Rotește 90°</span>
              <span className="evp-kbd">R</span>
            </button>
          )}
          <div className="evp-ctx-sep" />
          <button
            type="button"
            className="evp-ctx-item danger"
            disabled={!selected}
            onClick={() => {
              setCtxMenu(null);
              deleteSelected();
            }}
          >
            <span>Șterge</span>
            <span className="evp-kbd">⌫</span>
          </button>
        </div>
      )}

      {toast && (
        <div className="evp-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
