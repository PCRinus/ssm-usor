import './editor.css';

import { Button } from '@ssm-usor/ui/components/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@ssm-usor/ui/components/sheet';
import { cn } from '@ssm-usor/ui/lib/utils';
import {
  Check,
  Download,
  FilePlus2,
  Keyboard,
  Layers,
  Loader2,
  Monitor,
  Redo2,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  ANGLE_SNAP_STEP,
  getWallMetrics,
  isPolygonRoom,
  normalizeAngleDeg,
  rotatePolygonRoom,
  setWallAngleAndLength,
} from '../geometry';
import { exportEvacuationPlanPdf } from '../pdf';
import {
  CANVAS_GRID,
  cloneEvacuationPlan,
  type EvacuationDirection,
  type EvacuationPlanScene,
} from '../schema';
import { createStarterPlan, type StarterTemplateId } from '../templates';
import { Canvas } from './Canvas';
import { Inspector } from './Inspector';
import { Palette } from './Palette';
import { PrintPreview } from './PrintPreview';
import { produceScene } from './produce-scene';
import { listAllSelectableItems, translateElementsFromBaseline } from './selection';
import { ShortcutsDialog } from './ShortcutsDialog';
import { StartPlanDialog } from './StartPlanDialog';
import { TraceCropDialog, type TraceCropResult } from './TraceCropDialog';
import {
  buildPdfFilename,
  createElementId,
  detectIsMac,
  type EditorTool,
  type EditorView,
  type EvacuationPlanEditorProps,
  formatShortcutTokens,
  type PlanHistoryMode,
  type SelectionRef,
  type TraceCropRect,
  type TraceRotation,
  type TraceUnderlayState,
} from './types';

interface ClipboardEntry {
  type: SelectionRef['type'];
  data: unknown;
}

interface ClipboardState {
  items: ClipboardEntry[];
  pasteCount: number;
}

const MAX_HISTORY = 40;
const TEXT_HISTORY_BURST_MS = 800;

interface HistorySnapshot {
  plan: EvacuationPlanScene;
  trace: TraceUnderlayState;
}

interface HistoryState {
  past: HistorySnapshot[];
  future: HistorySnapshot[];
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [query]);

  return matches;
}

export function EvacuationPlanEditor({
  value,
  onChange,
  inventory,
  maxPostingPointsForExport,
  colophonText,
  statusText,
  statusPending = false,
  banner,
  headerLeft,
  headerExtra,
  showStartDialogOnMount = false,
  onNewPlan,
  onStartDialogDismiss,
  onExportPdf,
  className,
}: EvacuationPlanEditorProps) {
  const [view, setView] = useState<EditorView>('edit');
  const [tool, setTool] = useState<EditorTool>({ kind: 'select' });
  const [selectedItems, setSelectedItems] = useState<SelectionRef[]>([]);
  const selected = selectedItems.length === 1 ? selectedItems[0]! : null;
  const hasSelection = selectedItems.length > 0;
  const selectSingle = useCallback((sel: SelectionRef | null) => {
    setSelectedItems(sel ? [sel] : []);
  }, []);
  const [activePinId, setActivePinId] = useState<string | null>(value.postingPoints[0]?.id ?? null);
  const [placeAngle, setPlaceAngle] = useState<number>(0);
  const [placeFacing, setPlaceFacing] = useState<EvacuationDirection>(0);
  const [trace, setTrace] = useState<TraceUnderlayState>({
    dataUrl: null,
    opacity: 0.35,
    visible: true,
  });
  const cropSessionRef = useRef(0);
  const [traceCropModal, setTraceCropModal] = useState<{
    sessionId: number;
    sourceDataUrl: string;
    initialCrop?: TraceCropRect;
    initialRotation?: TraceRotation;
  } | null>(null);
  const [historyState, setHistoryState] = useState<HistoryState>({ past: [], future: [] });
  const historyRef = useRef<HistoryState>({ past: [], future: [] });
  const textBurstRef = useRef<{
    key: string | null;
    timer: ReturnType<typeof setTimeout> | null;
  }>({ key: null, timer: null });
  const [clipboard, setClipboard] = useState<ClipboardState | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [planDialogMode, setPlanDialogMode] = useState<'start' | 'replace' | null>(
    showStartDialogOnMount ? 'start' : null
  );
  const [paletteCollapsed, setPaletteCollapsed] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<'palette' | 'inspector' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [dragPlan, setDragPlan] = useState<EvacuationPlanScene | null>(null);
  const dragPlanRef = useRef<EvacuationPlanScene | null>(null);
  const dragBaseValueRef = useRef<EvacuationPlanScene | null>(null);
  const isDraggingRef = useRef(false);
  const dragAbortedRef = useRef(false);
  const mountedRef = useRef(true);
  const [isCanvasDragging, setIsCanvasDragging] = useState(false);
  const activePlan = dragPlan ?? value;

  const isMac = detectIsMac();
  const isTouchDevice = useMediaQuery('(hover: none) and (pointer: coarse)');
  const showSidePanels = useMediaQuery('(width >= 80rem)');
  if (showSidePanels && mobileSheet !== null) setMobileSheet(null);
  const shortcuts = formatShortcutTokens(isMac);

  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const currentPlan = useCallback(() => dragPlanRef.current ?? valueRef.current, []);

  useEffect(() => {
    valueRef.current = value;
    if (dragBaseValueRef.current !== null && value !== dragBaseValueRef.current) {
      // Independent external controlled value arrived mid-drag; cancel stale drag so release cannot clobber it.
      dragPlanRef.current = null;
      dragBaseValueRef.current = null;
      if (isDraggingRef.current) {
        dragAbortedRef.current = true;
      }
      setDragPlan(null);
      setIsCanvasDragging(false);
    }
  }, [value]);

  const traceRef = useRef(trace);
  useEffect(() => {
    traceRef.current = trace;
  }, [trace]);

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

  const commitDrag = useCallback((abortActivePointer: boolean) => {
    if (abortActivePointer && isDraggingRef.current) {
      dragAbortedRef.current = true;
    } else if (!abortActivePointer) {
      isDraggingRef.current = false;
      dragAbortedRef.current = false;
    }
    const baseMatches =
      dragBaseValueRef.current === null || valueRef.current === dragBaseValueRef.current;
    const committed = dragPlanRef.current;
    dragPlanRef.current = null;
    dragBaseValueRef.current = null;
    if (mountedRef.current) {
      setDragPlan(null);
      setIsCanvasDragging(false);
    }
    if (committed && baseMatches) {
      valueRef.current = committed;
      onChangeRef.current(committed);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const burst = textBurstRef.current;
    const onPageHide = () => commitDrag(false);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      mountedRef.current = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (burst.timer) clearTimeout(burst.timer);
      commitDrag(false);
    };
  }, [commitDrag]);

  const captureSnapshot = useCallback(
    (): HistorySnapshot => ({
      plan: cloneEvacuationPlan(currentPlan()),
      trace: { ...traceRef.current },
    }),
    [currentPlan]
  );

  const pushHistory = useCallback(() => {
    resetTextBurst();
    const snapshot = captureSnapshot();
    const nextHistory: HistoryState = {
      past: [...historyRef.current.past.slice(-(MAX_HISTORY - 1)), snapshot],
      future: [],
    };
    historyRef.current = nextHistory;
    setHistoryState(nextHistory);
  }, [captureSnapshot, resetTextBurst]);

  const handleCanvasPushHistory = useCallback(() => {
    if (dragAbortedRef.current) return;
    pushHistory();
  }, [pushHistory]);

  const handleDragStateChange = useCallback(
    (dragging: boolean) => {
      if (dragging) {
        isDraggingRef.current = true;
        dragAbortedRef.current = false;
        dragBaseValueRef.current = valueRef.current;
        if (mountedRef.current) setIsCanvasDragging(true);
        return;
      }
      commitDrag(false);
    },
    [commitDrag]
  );

  const handleViewChange = useCallback(
    (nextView: EditorView) => {
      if (nextView === view) return;
      commitDrag(true);
      setView(nextView);
    },
    [commitDrag, view]
  );

  const updatePlan = useCallback(
    (updater: (draft: EvacuationPlanScene) => void, recordHistory: PlanHistoryMode = false) => {
      if (isDraggingRef.current && recordHistory === false) {
        if (dragAbortedRef.current) return;
        if (dragBaseValueRef.current !== null && valueRef.current !== dragBaseValueRef.current) {
          dragPlanRef.current = null;
          dragBaseValueRef.current = null;
          dragAbortedRef.current = true;
          setDragPlan(null);
          setIsCanvasDragging(false);
          return;
        }
        const base = currentPlan();
        const next = produceScene(base, updater);
        if (next === base) return;
        dragPlanRef.current = next;
        setDragPlan(next);
        return;
      }
      if (recordHistory === true) {
        pushHistory();
      } else if (typeof recordHistory === 'string') {
        if (textBurstRef.current.key !== recordHistory) {
          const snapshot = captureSnapshot();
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
      const base = currentPlan();
      const next = produceScene(base, updater);
      dragPlanRef.current = null;
      dragBaseValueRef.current = null;
      if (isDraggingRef.current) {
        dragAbortedRef.current = true;
        setIsCanvasDragging(false);
      }
      setDragPlan(null);
      valueRef.current = next;
      onChange(next);
    },
    [captureSnapshot, currentPlan, onChange, pushHistory]
  );

  const undo = useCallback(() => {
    commitDrag(true);
    resetTextBurst();
    const current = historyRef.current;
    if (current.past.length === 0) return;
    const previous = current.past[current.past.length - 1];
    if (!previous) return;
    const nextHistory: HistoryState = {
      past: current.past.slice(0, -1),
      future: [...current.future, captureSnapshot()],
    };
    historyRef.current = nextHistory;
    setHistoryState(nextHistory);
    valueRef.current = previous.plan;
    traceRef.current = previous.trace;
    setTrace(previous.trace);
    onChange(previous.plan);
    setActivePinId(previous.plan.postingPoints[0]?.id ?? null);
    setSelectedItems([]);
  }, [captureSnapshot, commitDrag, onChange, resetTextBurst]);

  const redo = useCallback(() => {
    commitDrag(true);
    resetTextBurst();
    const current = historyRef.current;
    if (current.future.length === 0) return;
    const next = current.future[current.future.length - 1];
    if (!next) return;
    const nextHistory: HistoryState = {
      past: [...current.past, captureSnapshot()],
      future: current.future.slice(0, -1),
    };
    historyRef.current = nextHistory;
    setHistoryState(nextHistory);
    valueRef.current = next.plan;
    traceRef.current = next.trace;
    setTrace(next.trace);
    onChange(next.plan);
    setActivePinId(next.plan.postingPoints[0]?.id ?? null);
    setSelectedItems([]);
  }, [captureSnapshot, commitDrag, onChange, resetTextBurst]);

  const applyStarterPlan = useCallback(
    (
      templateId: StarterTemplateId,
      traceResult?: TraceCropResult | null,
      recordUndo: boolean = false
    ) => {
      if (recordUndo) {
        pushHistory();
      }
      dragPlanRef.current = null;
      dragBaseValueRef.current = null;
      if (isDraggingRef.current) {
        dragAbortedRef.current = true;
      }
      setDragPlan(null);
      setIsCanvasDragging(false);
      const starter = createStarterPlan(templateId);
      const nextTrace: TraceUnderlayState = traceResult
        ? {
            dataUrl: traceResult.dataUrl,
            sourceDataUrl: traceResult.sourceDataUrl,
            crop: traceResult.crop,
            rotation: traceResult.rotation,
            opacity: traceRef.current.opacity,
            visible: true,
          }
        : { dataUrl: null, opacity: traceRef.current.opacity, visible: true };
      valueRef.current = starter;
      traceRef.current = nextTrace;
      setTrace(nextTrace);
      onChange(starter);
      setSelectedItems([]);
      setTool({ kind: 'select' });
      setActivePinId(starter.postingPoints[0]?.id ?? null);
      if (recordUndo) {
        showToast(
          traceResult
            ? 'Plan nou din releveu încărcat (poți reveni cu Anulează)'
            : 'Plan nou încărcat (poți reveni cu Anulează)'
        );
      }
    },
    [onChange, pushHistory, showToast]
  );

  const openTraceCropDialog = useCallback(
    (sourceDataUrl: string, initialCrop?: TraceCropRect, initialRotation?: TraceRotation) => {
      setMobileSheet(null);
      cropSessionRef.current += 1;
      setTraceCropModal({
        sessionId: cropSessionRef.current,
        sourceDataUrl,
        initialCrop,
        initialRotation,
      });
    },
    []
  );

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

  const insertClonedObjects = useCallback(
    (entries: readonly ClipboardEntry[], offset: number, toastMsg: string) => {
      if (entries.length === 0) return;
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

      const nextSelection: SelectionRef[] = [];
      let lastPinId: string | null = null;

      updatePlan((draft) => {
        const tempPlan = cloneEvacuationPlan(currentPlan());
        const clonedRefs: SelectionRef[] = [];

        for (const entry of entries) {
          const copy = structuredClone(entry.data) as Record<string, unknown>;
          const newId = createElementId(prefixMap[entry.type]);
          copy.id = newId;

          if (entry.type === 'symbol') {
            delete copy.linkedInventoryId;
            delete copy.linkedInventoryKind;
          } else if (entry.type === 'pin' && typeof copy.label === 'string') {
            copy.label = `${copy.label} (copie)`;
          }

          const ref: SelectionRef = { type: entry.type, id: newId };
          nextSelection.push(ref);
          clonedRefs.push(ref);
          if (entry.type === 'pin') lastPinId = newId;

          const pushTo = (scene: EvacuationPlanScene, obj: Record<string, unknown>) => {
            switch (entry.type) {
              case 'room':
                scene.rooms.push(obj as EvacuationPlanScene['rooms'][number]);
                break;
              case 'wall':
                scene.walls.push(obj as EvacuationPlanScene['walls'][number]);
                break;
              case 'pillar':
                scene.pillars.push(obj as EvacuationPlanScene['pillars'][number]);
                break;
              case 'ramp':
                scene.ramps.push(obj as EvacuationPlanScene['ramps'][number]);
                break;
              case 'label':
                scene.labels.push(obj as EvacuationPlanScene['labels'][number]);
                break;
              case 'opening':
                scene.openings.push(obj as EvacuationPlanScene['openings'][number]);
                break;
              case 'route':
                scene.routes.push(obj as EvacuationPlanScene['routes'][number]);
                break;
              case 'symbol':
                scene.symbols.push(obj as EvacuationPlanScene['symbols'][number]);
                break;
              case 'pin':
                scene.postingPoints.push(obj as EvacuationPlanScene['postingPoints'][number]);
                break;
            }
          };

          pushTo(tempPlan, structuredClone(copy));
          pushTo(draft, copy);
        }

        translateElementsFromBaseline(draft, tempPlan, clonedRefs, offset, offset);
      }, true);

      setSelectedItems(nextSelection);
      if (lastPinId) setActivePinId(lastPinId);
      showToast(toastMsg);
    },
    [currentPlan, showToast, updatePlan]
  );

  const deleteSelected = useCallback(() => {
    if (selectedItems.length === 0) return;
    const toDelete = selectedItems;
    updatePlan((draft) => {
      const roomIds = new Set(toDelete.filter((s) => s.type === 'room').map((s) => s.id));
      const wallIds = new Set(toDelete.filter((s) => s.type === 'wall').map((s) => s.id));
      const pillarIds = new Set(toDelete.filter((s) => s.type === 'pillar').map((s) => s.id));
      const rampIds = new Set(toDelete.filter((s) => s.type === 'ramp').map((s) => s.id));
      const labelIds = new Set(toDelete.filter((s) => s.type === 'label').map((s) => s.id));
      const openingIds = new Set(toDelete.filter((s) => s.type === 'opening').map((s) => s.id));
      const routeIds = new Set(toDelete.filter((s) => s.type === 'route').map((s) => s.id));
      const symbolIds = new Set(toDelete.filter((s) => s.type === 'symbol').map((s) => s.id));
      const pinIds = new Set(toDelete.filter((s) => s.type === 'pin').map((s) => s.id));

      if (roomIds.size > 0) draft.rooms = draft.rooms.filter((x) => !roomIds.has(x.id));
      if (wallIds.size > 0) draft.walls = draft.walls.filter((x) => !wallIds.has(x.id));
      if (pillarIds.size > 0) draft.pillars = draft.pillars.filter((x) => !pillarIds.has(x.id));
      if (rampIds.size > 0) draft.ramps = draft.ramps.filter((x) => !rampIds.has(x.id));
      if (labelIds.size > 0) draft.labels = draft.labels.filter((x) => !labelIds.has(x.id));
      if (openingIds.size > 0) draft.openings = draft.openings.filter((x) => !openingIds.has(x.id));
      if (routeIds.size > 0) draft.routes = draft.routes.filter((x) => !routeIds.has(x.id));
      if (symbolIds.size > 0) draft.symbols = draft.symbols.filter((x) => !symbolIds.has(x.id));
      if (pinIds.size > 0) {
        draft.postingPoints = draft.postingPoints.filter((x) => !pinIds.has(x.id));
      }
    }, true);
    setSelectedItems([]);
  }, [selectedItems, updatePlan]);

  const copySelected = useCallback(() => {
    if (selectedItems.length === 0) return;
    const plan = currentPlan();
    const entries: ClipboardEntry[] = [];
    for (const sel of selectedItems) {
      const obj = getSelectedObject(plan, sel);
      if (obj) entries.push({ type: sel.type, data: structuredClone(obj) });
    }
    if (entries.length === 0) return;
    setClipboard({ items: entries, pasteCount: 0 });
    showToast(
      entries.length === 1
        ? `Copiat (${shortcuts.paste} pentru lipire)`
        : `${entries.length} elemente copiate (${shortcuts.paste} pentru lipire)`
    );
  }, [currentPlan, getSelectedObject, selectedItems, shortcuts.paste, showToast]);

  const pasteClipboard = useCallback(() => {
    if (!clipboard || clipboard.items.length === 0) return;
    const nextCount = clipboard.pasteCount + 1;
    setClipboard({ ...clipboard, pasteCount: nextCount });
    insertClonedObjects(
      clipboard.items,
      nextCount * CANVAS_GRID,
      clipboard.items.length === 1 ? 'Element lipit' : `${clipboard.items.length} elemente lipite`
    );
  }, [clipboard, insertClonedObjects]);

  const duplicateSelected = useCallback(() => {
    if (selectedItems.length === 0) return;
    const plan = currentPlan();
    const entries: ClipboardEntry[] = [];
    for (const sel of selectedItems) {
      const obj = getSelectedObject(plan, sel);
      if (obj) entries.push({ type: sel.type, data: obj });
    }
    if (entries.length === 0) return;
    insertClonedObjects(
      entries,
      CANVAS_GRID,
      entries.length === 1 ? 'Element duplicat' : `${entries.length} elemente duplicate`
    );
  }, [currentPlan, getSelectedObject, insertClonedObjects, selectedItems]);

  const rotateSelected = useCallback(
    (stepDeg: number = 90) => {
      if (!selected) return;
      if (selected.type === 'room') {
        updatePlan((draft) => {
          const room = draft.rooms.find((r) => r.id === selected.id);
          if (!room) return;
          if (isPolygonRoom(room) && room.points) {
            const rotated = rotatePolygonRoom(room.points, stepDeg);
            room.points = rotated.points;
            room.x = rotated.x;
            room.y = rotated.y;
            room.w = rotated.w;
            room.h = rotated.h;
            room.rotation = undefined;
            return;
          }
          const next = normalizeAngleDeg((room.rotation ?? 0) + stepDeg);
          room.rotation = next === 0 ? undefined : next;
        }, true);
      } else if (selected.type === 'pillar') {
        const currentPillar = currentPlan().pillars.find((p) => p.id === selected.id);
        if (!currentPillar || currentPillar.shape === 'round') return;
        updatePlan((draft) => {
          const pillar = draft.pillars.find((p) => p.id === selected.id);
          if (!pillar || pillar.shape === 'round') return;
          const next = normalizeAngleDeg((pillar.rotation ?? 0) + stepDeg);
          pillar.rotation = next === 0 ? undefined : next;
        }, true);
      } else if (selected.type === 'opening') {
        updatePlan((draft) => {
          const op = draft.openings.find((o) => o.id === selected.id);
          if (op) op.angle = normalizeAngleDeg(op.angle + stepDeg);
        }, true);
      } else if (selected.type === 'wall') {
        updatePlan((draft) => {
          const wall = draft.walls.find((w) => w.id === selected.id);
          if (!wall) return;
          const metrics = getWallMetrics(wall);
          const next = setWallAngleAndLength(wall, metrics.angleDeg + stepDeg, metrics.length);
          wall.x1 = next.x1;
          wall.y1 = next.y1;
          wall.x2 = next.x2;
          wall.y2 = next.y2;
        }, true);
      } else if (selected.type === 'pin') {
        updatePlan((draft) => {
          const pin = draft.postingPoints.find((p) => p.id === selected.id);
          if (pin) pin.facing = ((pin.facing + 90) % 360) as EvacuationDirection;
        }, true);
      } else if (selected.type === 'ramp') {
        updatePlan((draft) => {
          const ramp = draft.ramps.find((r) => r.id === selected.id);
          if (!ramp) return;
          const next = normalizeAngleDeg((ramp.rotation ?? 0) + stepDeg);
          ramp.rotation = next === 0 ? undefined : next;
        }, true);
      } else if (selected.type === 'label') {
        updatePlan((draft) => {
          const lbl = draft.labels.find((l) => l.id === selected.id);
          if (!lbl) return;
          const next = normalizeAngleDeg((lbl.rotation ?? 0) + stepDeg);
          lbl.rotation = lbl.kind === 'north_arrow' ? next : next === 0 ? undefined : next;
        }, true);
      }
    },
    [currentPlan, selected, updatePlan]
  );

  const nudgeSelected = useCallback(
    (dx: number, dy: number) => {
      if (selectedItems.length === 0) return;
      const items = selectedItems;
      const baseline = cloneEvacuationPlan(currentPlan());
      updatePlan((draft) => {
        translateElementsFromBaseline(draft, baseline, items, dx, dy);
      }, true);
    },
    [currentPlan, selectedItems, updatePlan]
  );

  const effectivePinId =
    activePlan.postingPoints.find((p) => p.id === activePinId)?.id ??
    activePlan.postingPoints[0]?.id ??
    null;

  const exportOptions = useMemo(
    () =>
      maxPostingPointsForExport === 1 && effectivePinId
        ? { postingPointId: effectivePinId, colophonText }
        : { maxPostingPoints: maxPostingPointsForExport, colophonText },
    [maxPostingPointsForExport, effectivePinId, colophonText]
  );

  const handleDownloadPdf = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const plan = currentPlan();
      const pdfBytes = await exportEvacuationPlanPdf(plan, exportOptions);
      const filename = buildPdfFilename(plan);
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
  }, [currentPlan, exportOptions, isExporting, onExportPdf, showToast]);

  useEffect(() => {
    const onPointerDown = (e: globalThis.PointerEvent) => {
      const target = e.target as Element | null;
      if (!target?.closest('[data-evp-ctx-menu]')) setCtxMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (planDialogMode !== null || shortcutsOpen) return;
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
      if (mod && key === 'a' && view === 'edit') {
        e.preventDefault();
        const all = listAllSelectableItems(currentPlan());
        setTool({ kind: 'select' });
        setSelectedItems(all);
        if (all.length > 0) {
          showToast(all.length === 1 ? '1 element selectat' : `${all.length} elemente selectate`);
        }
        return;
      }
      if (mod && key === 'c' && view === 'edit' && hasSelection) {
        e.preventDefault();
        copySelected();
        return;
      }
      if (mod && key === 'v' && view === 'edit' && clipboard) {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      if (mod && key === 'd' && view === 'edit' && hasSelection) {
        e.preventDefault();
        duplicateSelected();
        return;
      }
      if (e.key === 'Escape') {
        setCtxMenu(null);
        if (tool.kind !== 'select') {
          setTool({ kind: 'select' });
        } else if (hasSelection) {
          setSelectedItems([]);
        }
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && view === 'edit' && hasSelection) {
        e.preventDefault();
        deleteSelected();
        return;
      }
      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        view === 'edit' &&
        hasSelection &&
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
        const step = e.shiftKey ? ANGLE_SNAP_STEP : 90;
        if (tool.kind === 'opening') {
          setPlaceAngle((a) => normalizeAngleDeg(a + step));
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
        rotateSelected(step);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    clipboard,
    copySelected,
    currentPlan,
    deleteSelected,
    duplicateSelected,
    hasSelection,
    isMac,
    nudgeSelected,
    pasteClipboard,
    planDialogMode,
    redo,
    rotateSelected,
    shortcutsOpen,
    showToast,
    tool,
    undo,
    view,
  ]);

  const canRotateSelected =
    selected?.type === 'room' ||
    (selected?.type === 'pillar' &&
      activePlan.pillars.find((p) => p.id === selected.id)?.shape !== 'round') ||
    selected?.type === 'opening' ||
    selected?.type === 'wall' ||
    selected?.type === 'pin' ||
    selected?.type === 'ramp' ||
    selected?.type === 'label';

  return (
    <div
      className={cn(
        'relative flex h-full w-full flex-col bg-background text-foreground',
        className
      )}
    >
      {banner}

      <header
        data-testid="evacuation-topbar"
        className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 md:gap-3 md:px-4"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {headerLeft ?? (
            <span className="truncate text-sm font-semibold text-foreground">Plan de evacuare</span>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Mod de vizualizare"
          className="inline-flex shrink-0 rounded-lg border border-border bg-secondary p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === 'edit'}
            onClick={() => handleViewChange('edit')}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3',
              view === 'edit'
                ? 'bg-card font-semibold text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <span className="lg:hidden">Editare</span>
            <span className="hidden lg:inline">Editare schiță</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'preview'}
            onClick={() => handleViewChange('preview')}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3',
              view === 'preview'
                ? 'bg-card font-semibold text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <span className="lg:hidden">Tipar</span>
            <span className="hidden lg:inline">Previzualizare tipar</span>
          </button>
        </div>

        <div className="hidden shrink-0 items-center justify-end gap-1.5 md:flex">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="evacuation-new-plan-button"
            onClick={onNewPlan ?? (() => setPlanDialogMode('replace'))}
          >
            <FilePlus2 className="size-3.5" aria-hidden="true" />
            Plan nou
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={historyState.past.length === 0}
            onClick={undo}
            title={`Anulează (${shortcuts.undo})`}
            aria-label={`Anulează (${shortcuts.undo})`}
          >
            <Undo2 className="size-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Anulează</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={historyState.future.length === 0}
            onClick={redo}
            title={`Refă (${shortcuts.redo})`}
            aria-label={`Refă (${shortcuts.redo})`}
          >
            <Redo2 className="size-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Refă</span>
          </Button>

          {!isTouchDevice && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Scurtături"
              data-testid="evacuation-shortcuts-button"
              onClick={() => setShortcutsOpen(true)}
            >
              <Keyboard className="size-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">Scurtături</span>
            </Button>
          )}

          {statusText && (
            <span
              role="status"
              aria-live="polite"
              data-testid="evacuation-plan-save-status"
              data-pending={statusPending ? 'true' : 'false'}
              className="hidden w-[7.25rem] shrink-0 items-center justify-end gap-1 px-1.5 text-xs whitespace-nowrap text-muted-foreground lg:inline-flex"
            >
              {statusPending ? (
                <Loader2
                  className="size-3 shrink-0 animate-spin text-muted-foreground"
                  aria-hidden="true"
                />
              ) : (
                <Check className="size-3 shrink-0 text-success-foreground" aria-hidden="true" />
              )}
              {statusText}
            </span>
          )}

          {headerExtra}

          <Button
            type="button"
            variant="default"
            size="sm"
            data-testid="evacuation-download-pdf"
            disabled={isExporting}
            onClick={handleDownloadPdf}
          >
            <Download className="size-3.5" aria-hidden="true" />
            {isExporting ? 'Se generează…' : 'Descarcă PDF'}
          </Button>
        </div>

        <div className="flex items-center gap-0.5 md:hidden">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={historyState.past.length === 0}
            aria-label="Anulează"
            data-testid="evacuation-mobile-undo"
            onClick={undo}
          >
            <Undo2 className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={historyState.future.length === 0}
            aria-label="Refă"
            data-testid="evacuation-mobile-redo"
            onClick={redo}
          >
            <Redo2 className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Plan nou"
            onClick={onNewPlan ?? (() => setPlanDialogMode('replace'))}
          >
            <FilePlus2 className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </header>

      <div
        data-testid="evacuation-plan-mobile-note"
        className="flex shrink-0 items-center gap-2 border-b border-border bg-card px-3 py-2 text-xs text-muted-foreground md:hidden"
      >
        <Monitor className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span>
          Pentru desenare comodă recomandăm un ecran mai mare. Poți ajusta detaliile și descărca
          PDF-ul direct de aici.
        </span>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden pb-16 xl:pb-0">
        {view === 'edit' && mobileSheet !== 'palette' && (
          <Palette
            tool={tool}
            onSelectTool={setTool}
            plan={value}
            inventory={inventory}
            trace={trace}
            onTraceChange={setTrace}
            onRequestTraceCrop={openTraceCropDialog}
            collapsed={paletteCollapsed}
            onToggleCollapse={() => setPaletteCollapsed((c) => !c)}
          />
        )}

        {view === 'edit' ? (
          <Canvas
            plan={activePlan}
            tool={tool}
            selectedItems={selectedItems}
            placeAngle={placeAngle}
            placeFacing={placeFacing}
            trace={trace}
            isTouchDevice={isTouchDevice}
            onSelectItems={setSelectedItems}
            onFocusPin={setActivePinId}
            onSelectTool={setTool}
            onPushHistory={handleCanvasPushHistory}
            onUpdatePlan={updatePlan}
            onDragStateChange={handleDragStateChange}
            onOpenContextMenu={(x, y) => setCtxMenu({ x, y })}
            onToast={showToast}
          />
        ) : (
          <PrintPreview
            plan={activePlan}
            activePinId={effectivePinId}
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
            onChangeInstructionStyle={(instructionStyle) =>
              updatePlan((d) => {
                d.meta.instructionStyle = instructionStyle;
              }, true)
            }
            maxPostingPointsForExport={maxPostingPointsForExport}
            colophonText={colophonText}
          />
        )}

        {mobileSheet !== 'inspector' && (
          <Inspector
            exportOptions={exportOptions}
            plan={activePlan}
            view={view}
            selectedItems={selectedItems}
            activePinId={effectivePinId}
            inventory={inventory}
            collapsed={inspectorCollapsed}
            deferPrintChecks={isCanvasDragging}
            onToggleCollapse={() => setInspectorCollapsed((c) => !c)}
            onDeselect={() => setSelectedItems([])}
            onSelect={selectSingle}
            onFocusPin={setActivePinId}
            onDuplicateSelected={duplicateSelected}
            onCopySelected={copySelected}
            onDeleteSelected={deleteSelected}
            onUpdatePlan={updatePlan}
          />
        )}
      </div>

      <div
        data-testid="evacuation-mobile-bottom-bar"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t border-border bg-card px-3 py-2.5 xl:hidden"
      >
        {view === 'edit' && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="flex-1"
            data-testid="evacuation-mobile-elements-btn"
            onClick={() => setMobileSheet('palette')}
          >
            <Layers className="size-4" aria-hidden="true" />
            Elemente
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="flex-1"
          data-testid="evacuation-mobile-details-btn"
          onClick={() => setMobileSheet('inspector')}
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          Detalii
        </Button>
        <Button
          type="button"
          variant="default"
          size="sm"
          className="flex-[1.3] md:hidden"
          disabled={isExporting}
          onClick={handleDownloadPdf}
        >
          <Download className="size-4" aria-hidden="true" />
          {isExporting ? 'Se generează…' : 'Descarcă PDF'}
        </Button>
      </div>

      <Sheet
        open={mobileSheet === 'palette'}
        onOpenChange={(open) => setMobileSheet(open ? 'palette' : null)}
      >
        <SheetContent
          side="bottom"
          data-testid="evacuation-mobile-elements-sheet"
          className="max-h-[82dvh] gap-0 rounded-t-2xl bg-card p-0"
        >
          <SheetHeader className="border-b border-border px-4 py-3 text-left">
            <SheetTitle className="text-base">Elemente</SheetTitle>
            <SheetDescription className="sr-only">
              Paletă de elemente și simboluri pentru planul de evacuare
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Palette
              tool={tool}
              onSelectTool={(nextTool) => {
                setTool(nextTool);
                setMobileSheet(null);
              }}
              plan={value}
              inventory={inventory}
              trace={trace}
              onTraceChange={setTrace}
              onRequestTraceCrop={openTraceCropDialog}
              inSheet
            />
          </div>
        </SheetContent>
      </Sheet>

      <Sheet
        open={mobileSheet === 'inspector'}
        onOpenChange={(open) => setMobileSheet(open ? 'inspector' : null)}
      >
        <SheetContent
          side="bottom"
          data-testid="evacuation-mobile-details-sheet"
          className="max-h-[85dvh] gap-0 rounded-t-2xl bg-card p-0"
        >
          <SheetHeader className="border-b border-border px-4 py-3 text-left">
            <SheetTitle className="text-base">Detaliile planului</SheetTitle>
            <SheetDescription className="sr-only">
              Verificări, puncte de afișare și datele tipărite pe afiș
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Inspector
              exportOptions={exportOptions}
              plan={activePlan}
              view={view}
              selectedItems={selectedItems}
              activePinId={effectivePinId}
              inventory={inventory}
              inSheet
              deferPrintChecks={isCanvasDragging}
              onDeselect={() => setSelectedItems([])}
              onSelect={selectSingle}
              onFocusPin={setActivePinId}
              onDuplicateSelected={duplicateSelected}
              onCopySelected={copySelected}
              onDeleteSelected={deleteSelected}
              onUpdatePlan={updatePlan}
            />
          </div>
        </SheetContent>
      </Sheet>

      <StartPlanDialog
        open={planDialogMode !== null}
        mode={planDialogMode ?? 'start'}
        onOpenChange={(open) => {
          if (!open) {
            if (planDialogMode === 'start') {
              onStartDialogDismiss?.();
            }
            setPlanDialogMode(null);
          }
        }}
        onConfirm={(templateId, traceResult) => {
          const isReplace = planDialogMode === 'replace';
          applyStarterPlan(templateId, traceResult, isReplace);
          if (!isReplace) {
            onStartDialogDismiss?.();
          }
          setPlanDialogMode(null);
        }}
      />

      <TraceCropDialog
        open={traceCropModal !== null}
        sessionId={traceCropModal?.sessionId ?? 0}
        sourceDataUrl={traceCropModal?.sourceDataUrl ?? null}
        initialCrop={traceCropModal?.initialCrop}
        initialRotation={traceCropModal?.initialRotation}
        onOpenChange={(open) => {
          if (!open) setTraceCropModal(null);
        }}
        onConfirm={(result) => {
          const nextTrace: TraceUnderlayState = {
            dataUrl: result.dataUrl,
            sourceDataUrl: result.sourceDataUrl,
            crop: result.crop,
            rotation: result.rotation,
            opacity: traceRef.current.opacity,
            visible: true,
          };
          traceRef.current = nextTrace;
          setTrace(nextTrace);
          setTraceCropModal(null);
        }}
      />

      {!isTouchDevice && (
        <ShortcutsDialog open={shortcutsOpen} isMac={isMac} onOpenChange={setShortcutsOpen} />
      )}

      {ctxMenu && (
        <div
          data-evp-ctx-menu
          className="fixed z-50 min-w-[196px] rounded-lg border border-border bg-card p-1 shadow-lg"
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
            className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-xs text-foreground hover:bg-secondary disabled:opacity-40"
            disabled={!hasSelection}
            onClick={() => {
              setCtxMenu(null);
              duplicateSelected();
            }}
          >
            <span>
              {selectedItems.length > 1 ? `Duplică (${selectedItems.length})` : 'Duplică'}
            </span>
            <kbd className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              {shortcuts.duplicate}
            </kbd>
          </button>
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-xs text-foreground hover:bg-secondary disabled:opacity-40"
            disabled={!hasSelection}
            onClick={() => {
              setCtxMenu(null);
              copySelected();
            }}
          >
            <span>
              {selectedItems.length > 1 ? `Copiază (${selectedItems.length})` : 'Copiază'}
            </span>
            <kbd className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              {shortcuts.copy}
            </kbd>
          </button>
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-xs text-foreground hover:bg-secondary disabled:opacity-40"
            disabled={!clipboard}
            onClick={() => {
              setCtxMenu(null);
              pasteClipboard();
            }}
          >
            <span>Lipește</span>
            <kbd className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              {shortcuts.paste}
            </kbd>
          </button>
          {canRotateSelected && (
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-xs text-foreground hover:bg-secondary"
              onClick={() => {
                setCtxMenu(null);
                rotateSelected();
              }}
            >
              <span>Rotește 90°</span>
              <kbd className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                R
              </kbd>
            </button>
          )}
          <div className="my-1 h-px bg-border" />
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-xs text-destructive-foreground hover:bg-destructive-soft disabled:opacity-40"
            disabled={!hasSelection}
            onClick={() => {
              setCtxMenu(null);
              deleteSelected();
            }}
          >
            <span>{selectedItems.length > 1 ? `Șterge (${selectedItems.length})` : 'Șterge'}</span>
            <kbd className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              {shortcuts.deleteKey}
            </kbd>
          </button>
        </div>
      )}

      {toast && (
        <div
          className="pointer-events-none fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground shadow-lg xl:bottom-4"
          role="status"
          aria-live="polite"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
