import { Button } from '@ssm-usor/ui/components/button';
import { Minus, Plus } from 'lucide-react';
import {
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { syncedItemToSymbolKind } from '../checks';
import {
  ANGLE_SNAP_STEP,
  buildOrthogonalRoute,
  type CanvasViewport,
  clamp,
  collectWallSnapVertices,
  computeBoxRotationFromPointer,
  computeOpeningEndpointResize,
  computePolygonBounds,
  computePolygonCentroid,
  computeRotatedBoxResize,
  computeWallEndpointResize,
  DEFAULT_CANVAS_VIEWPORT,
  findRouteSnapTarget,
  getViewportViewBox,
  getWallMetrics,
  isPolygonRoom,
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  normalizeAngleDeg,
  panViewportBy,
  rotatePolygonRoom,
  roundCoord,
  setWallAngleAndLength,
  snapAngleDeg,
  snapOpeningToNearestWall,
  snapToGrid,
  symbolCanvasInset,
  translatePolygonPoints,
  WALL_CORNER_SNAP_THRESHOLD,
  WALL_MIN_LENGTH,
  zoomViewportAtPoint,
} from '../geometry';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  cloneEvacuationPlan,
  type EvacuationDirection,
  type EvacuationPlanScene,
  type EvacuationPoint,
} from '../schema';
import { ISO_COLORS, OPENING_STYLES, ROOM_STYLES, SYMBOL_BY_KIND } from '../symbols';
import { CanvasPlacementGhosts, CanvasSceneElements, CanvasSelectionOverlay } from './CanvasLayers';
import {
  clampGroupDelta,
  findElementsInMarquee,
  isSelectedItem,
  type MarqueeRect,
  mergeSelectionItems,
  normalizeMarqueeRect,
  toggleSelectionItem,
  translateElementsFromBaseline,
} from './selection';
import {
  createElementId,
  type EditorTool,
  type PlanHistoryMode,
  type SelectionRef,
  type TraceUnderlayState,
} from './types';

const DRAG_THRESHOLD_PX = 4;
const ZOOM_BUTTON_STEP = 0.2;

interface CanvasProps {
  plan: EvacuationPlanScene;
  tool: EditorTool;
  selectedItems: readonly SelectionRef[];
  placeAngle: number;
  placeFacing: EvacuationDirection;
  trace: TraceUnderlayState;
  isTouchDevice?: boolean;
  onSelectItems: (items: SelectionRef[]) => void;
  onFocusPin: (pinId: string) => void;
  onSelectTool: (tool: EditorTool) => void;
  onPushHistory: () => void;
  onUpdatePlan: (
    updater: (draft: EvacuationPlanScene) => void,
    recordHistory?: PlanHistoryMode
  ) => void;
  onDragStateChange?: (dragging: boolean) => void;
  onOpenContextMenu: (clientX: number, clientY: number) => void;
  onToast: (message: string) => void;
}

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

type ActiveDrag =
  | {
      kind: 'pan';
      startClientX: number;
      startClientY: number;
      startViewport: CanvasViewport;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'resize_box';
      boxType: 'room' | 'pillar' | 'ramp';
      id: string;
      corner: ResizeCorner;
      orig: { x: number; y: number; w: number; h: number; rotation?: number };
      minSize: number;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'rotate_box';
      boxType: 'room' | 'pillar' | 'ramp';
      id: string;
      center: EvacuationPoint;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'rotate_polygon';
      id: string;
      center: EvacuationPoint;
      origPoints: EvacuationPoint[];
      startPointerDeg: number;
      lastDeltaDeg: number;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'rotate_wall';
      id: string;
      center: EvacuationPoint;
      orig: { x1: number; y1: number; x2: number; y2: number };
      length: number;
      lastDeg: number;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'rotate_opening';
      id: string;
      center: EvacuationPoint;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'rotate_label';
      id: string;
      center: EvacuationPoint;
      isNorthArrow: boolean;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'rotate_pin';
      id: string;
      center: EvacuationPoint;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'opening_end';
      id: string;
      handle: 'start' | 'end';
      orig: { x: number; y: number; angle: number; width: number };
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'move';
      selType: Exclude<SelectionRef['type'], 'route' | 'wall'>;
      id: string;
      offsetX: number;
      offsetY: number;
      origX: number;
      origY: number;
      origAngle?: number;
      origPoints?: EvacuationPoint[];
      w: number;
      h: number;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'room_pt';
      roomId: string;
      idx: number;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'wall_move';
      id: string;
      startPt: EvacuationPoint;
      orig: { x1: number; y1: number; x2: number; y2: number };
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'wall_end';
      id: string;
      end: 1 | 2;
      orig: { x1: number; y1: number; x2: number; y2: number };
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'route_pt';
      routeId: string;
      idx: number;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'group_move';
      items: SelectionRef[];
      clickedItem: SelectionRef;
      startRaw: EvacuationPoint;
      baselinePlan: EvacuationPlanScene;
      lastDx: number;
      lastDy: number;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'marquee';
      startRaw: EvacuationPoint;
      additive: boolean;
      baseSelection: SelectionRef[];
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    };

export function Canvas({
  plan,
  tool,
  selectedItems,
  placeAngle,
  placeFacing,
  trace,
  isTouchDevice = false,
  onSelectItems,
  onFocusPin,
  onSelectTool,
  onPushHistory,
  onUpdatePlan,
  onDragStateChange,
  onOpenContextMenu,
  onToast,
}: CanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<ActiveDrag | null>(null);
  const touchPointersRef = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const pinchRef = useRef<{
    distance: number;
    midClientX: number;
    midClientY: number;
    viewport: CanvasViewport;
  } | null>(null);

  const [viewport, setViewportState] = useState<CanvasViewport>(DEFAULT_CANVAS_VIEWPORT);
  const viewportRef = useRef(viewport);
  const setViewport = useCallback(
    (next: CanvasViewport | ((prev: CanvasViewport) => CanvasViewport)) => {
      setViewportState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        viewportRef.current = resolved;
        return resolved;
      });
    },
    []
  );

  const [spaceHeld, setSpaceHeld] = useState(false);
  const spaceHeldRef = useRef(false);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [isDragging, setIsDraggingState] = useState(false);
  const isDraggingRef = useRef(false);
  const onDragStateChangeRef = useRef(onDragStateChange);
  useEffect(() => {
    onDragStateChangeRef.current = onDragStateChange;
  }, [onDragStateChange]);
  const setIsDragging = useCallback((next: boolean) => {
    if (isDraggingRef.current === next) return;
    isDraggingRef.current = next;
    setIsDraggingState(next);
    onDragStateChangeRef.current?.(next);
  }, []);
  useEffect(() => {
    return () => {
      if (dragRef.current || isDraggingRef.current) {
        dragRef.current = null;
        isDraggingRef.current = false;
        onDragStateChangeRef.current?.(false);
      }
    };
  }, []);
  const [isRotating, setIsRotating] = useState(false);
  const [polygonRotateDeg, setPolygonRotateDeg] = useState<number | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [hoverPoint, setHoverPoint] = useState<EvacuationPoint | null>(null);
  const [drawingRoute, setDrawingRoute] = useState<EvacuationPoint[] | null>(null);
  const [routeDrag, setRouteDrag] = useState<{
    startPt: EvacuationPoint;
    currentPt: EvacuationPoint;
    hasDragged: boolean;
    diagonal: boolean;
  } | null>(null);
  const [wallDrag, setWallDrag] = useState<{
    startPt: EvacuationPoint;
    currentPt: EvacuationPoint;
  } | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);
  const [prevToolKind, setPrevToolKind] = useState(tool.kind);

  if (prevToolKind !== tool.kind) {
    setPrevToolKind(tool.kind);
    if (tool.kind !== 'route') {
      if (drawingRoute !== null) setDrawingRoute(null);
      if (routeDrag !== null) setRouteDrag(null);
    }
    if (tool.kind !== 'wall' && wallDrag !== null) {
      setWallDrag(null);
    }
    if (tool.kind !== 'select' && marqueeRect !== null) {
      setMarqueeRect(null);
    }
  }

  const getSvgRenderedRect = useCallback((svg: SVGSVGElement, box: { w: number; h: number }) => {
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || box.w <= 0 || box.h <= 0) {
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    }
    // Match preserveAspectRatio="xMidYMid meet" letterboxing when the stage clamps height.
    const scale = Math.min(rect.width / box.w, rect.height / box.h);
    const width = box.w * scale;
    const height = box.h * scale;
    return {
      left: rect.left + (rect.width - width) / 2,
      top: rect.top + (rect.height - height) / 2,
      width,
      height,
    };
  }, []);

  const clientToSvgPoint = useCallback(
    (
      clientX: number,
      clientY: number,
      vp: CanvasViewport = viewportRef.current
    ): EvacuationPoint => {
      const svg = svgRef.current;
      if (!svg) return { x: 20, y: 20 };
      const box = getViewportViewBox(vp);
      const rendered = getSvgRenderedRect(svg, box);
      if (rendered.width <= 0 || rendered.height <= 0) return { x: 20, y: 20 };
      return {
        x: box.x + ((clientX - rendered.left) / rendered.width) * box.w,
        y: box.y + ((clientY - rendered.top) / rendered.height) * box.h,
      };
    },
    [getSvgRenderedRect]
  );

  const zoomByStep = useCallback(
    (delta: number) => {
      setViewport((prev) => {
        const box = getViewportViewBox(prev);
        const center = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
        return zoomViewportAtPoint(prev, prev.zoom + delta, center);
      });
    },
    [setViewport]
  );

  const resetViewport = useCallback(() => {
    setViewport(DEFAULT_CANVAS_VIEWPORT);
  }, [setViewport]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const tag = activeEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (document.querySelector('[role="dialog"]')) return;

      if (e.key === 'Escape') {
        setDrawingRoute(null);
        setRouteDrag(null);
        setWallDrag(null);
        return;
      }

      if (
        e.code === 'Space' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        tag !== 'BUTTON' &&
        tag !== 'A'
      ) {
        if (!spaceHeldRef.current) {
          spaceHeldRef.current = true;
          setSpaceHeld(true);
        }
        e.preventDefault();
        return;
      }

      if (e.key === 'Shift') {
        setShiftHeld(true);
      }

      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          zoomByStep(ZOOM_BUTTON_STEP);
          return;
        }
        if (e.key === '-') {
          e.preventDefault();
          zoomByStep(-ZOOM_BUTTON_STEP);
          return;
        }
        if (e.key === '0') {
          e.preventDefault();
          resetViewport();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(false);
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
        setSpaceHeld(false);
      }
    };

    const onWindowBlur = () => {
      spaceHeldRef.current = false;
      setSpaceHeld(false);
      setShiftHeld(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [resetViewport, zoomByStep]);

  // Passive: false wheel listener so Ctrl/Cmd+wheel and trackpad pinch zoom the SVG without zooming the page chrome.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const prev = viewportRef.current;
      const anchor = clientToSvgPoint(e.clientX, e.clientY, prev);
      const factor = Math.exp(-e.deltaY * 0.0025);
      const next = zoomViewportAtPoint(prev, prev.zoom * factor, anchor);
      viewportRef.current = next;
      setViewport(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [clientToSvgPoint, setViewport]);

  const isSelect = tool.kind === 'select';
  const activeDrawingRoute = tool.kind === 'route' ? drawingRoute : null;
  const activeRouteDrag = tool.kind === 'route' ? routeDrag : null;
  const activeWallDrag = tool.kind === 'wall' ? wallDrag : null;

  const rawPtFromPointerEvent = (e: { clientX: number; clientY: number }): EvacuationPoint =>
    clientToSvgPoint(e.clientX, e.clientY);

  const ptFromPointerEvent = (e: { clientX: number; clientY: number }): EvacuationPoint => {
    const raw = rawPtFromPointerEvent(e);
    const inset = tool.kind === 'symbol' ? symbolCanvasInset(tool.symbolKind) : 20;
    return {
      x: clamp(snapToGrid(raw.x), inset, CANVAS_WIDTH - inset),
      y: clamp(snapToGrid(raw.y), 20, CANVAS_HEIGHT - 20),
    };
  };

  const commitRoute = (points: EvacuationPoint[], toastMsg?: string) => {
    if (points.length >= 2) {
      const id = createElementId('rt');
      onUpdatePlan((draft) => {
        draft.routes.push({ id, kind: 'primary', points });
      }, true);
      onSelectItems([{ type: 'route', id }]);
      if (toastMsg) onToast(toastMsg);
    }
    setDrawingRoute(null);
    setRouteDrag(null);
    onSelectTool({ kind: 'select' });
  };

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch') {
      touchPointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
      if (touchPointersRef.current.size === 2) {
        dragRef.current = null;
        setIsDragging(false);
        setIsRotating(false);
        setPolygonRotateDeg(null);
        setRouteDrag(null);
        setWallDrag(null);
        setMarqueeRect(null);
        const pts = [...touchPointersRef.current.values()];
        const a = pts[0]!;
        const b = pts[1]!;
        pinchRef.current = {
          distance: Math.max(10, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY)),
          midClientX: (a.clientX + b.clientX) / 2,
          midClientY: (a.clientY + b.clientY) / 2,
          viewport: viewportRef.current,
        };
        svgRef.current?.setPointerCapture?.(e.pointerId);
        return;
      }
    }

    if (e.button === 1 || (e.button === 0 && spaceHeldRef.current)) {
      e.preventDefault();
      dragRef.current = {
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startViewport: viewportRef.current,
        moved: true,
        pushed: false,
      };
      setIsPanning(true);
      svgRef.current?.setPointerCapture?.(e.pointerId);
      return;
    }

    if (e.button !== 0) return;
    const active = document.activeElement;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
      active.blur();
    }
    const pt = ptFromPointerEvent(e);
    const target = e.target as Element;

    if (isSelect) {
      const openingEndEl = target.closest<SVGElement>('[data-opening-end]');
      if (openingEndEl) {
        const [id, handle] = (openingEndEl.dataset.openingEnd ?? '').split(':') as [
          string,
          'start' | 'end',
        ];
        const opening = plan.openings.find((o) => o.id === id);
        if (opening && (handle === 'start' || handle === 'end')) {
          dragRef.current = {
            kind: 'opening_end',
            id,
            handle,
            orig: {
              x: opening.x,
              y: opening.y,
              angle: opening.angle,
              width: opening.width,
            },
            startClientX: e.clientX,
            startClientY: e.clientY,
            moved: false,
            pushed: false,
          };
          setIsDragging(true);
          svgRef.current?.setPointerCapture?.(e.pointerId);
          return;
        }
      }

      const rotateEl = target.closest<SVGElement>('[data-rotate-box]');
      if (rotateEl) {
        const [boxType, id] = (rotateEl.dataset.rotateBox ?? '').split(':') as [
          'room' | 'pillar' | 'ramp',
          string,
        ];
        const box =
          boxType === 'room'
            ? plan.rooms.find((r) => r.id === id)
            : boxType === 'pillar'
              ? plan.pillars.find((p) => p.id === id)
              : plan.ramps.find((r) => r.id === id);
        if (box) {
          dragRef.current = {
            kind: 'rotate_box',
            boxType,
            id,
            center: { x: box.x + box.w / 2, y: box.y + box.h / 2 },
            startClientX: e.clientX,
            startClientY: e.clientY,
            moved: false,
            pushed: false,
          };
          setIsDragging(true);
          setIsRotating(true);
          svgRef.current?.setPointerCapture?.(e.pointerId);
          return;
        }
      }

      const rotateAnyEl = target.closest<SVGElement>('[data-rotate-el]');
      if (rotateAnyEl) {
        const [elKind, id] = (rotateAnyEl.dataset.rotateEl ?? '').split(':');
        if (elKind === 'polygon_room' && id) {
          const room = plan.rooms.find((r) => r.id === id);
          if (room && isPolygonRoom(room) && room.points) {
            const center = computePolygonCentroid(room.points);
            const raw = rawPtFromPointerEvent(e);
            const startPointerDeg =
              (Math.atan2(raw.y - center.y, raw.x - center.x) * 180) / Math.PI;
            dragRef.current = {
              kind: 'rotate_polygon',
              id,
              center,
              origPoints: room.points.map((p) => ({ x: p.x, y: p.y })),
              startPointerDeg,
              lastDeltaDeg: 0,
              startClientX: e.clientX,
              startClientY: e.clientY,
              moved: false,
              pushed: false,
            };
            setIsDragging(true);
            setIsRotating(true);
            setPolygonRotateDeg(0);
            svgRef.current?.setPointerCapture?.(e.pointerId);
            return;
          }
        } else if (elKind === 'wall' && id) {
          const wall = plan.walls.find((w) => w.id === id);
          if (wall) {
            const metrics = getWallMetrics(wall);
            dragRef.current = {
              kind: 'rotate_wall',
              id,
              center: { x: metrics.cx, y: metrics.cy },
              orig: { x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2 },
              length: metrics.length,
              lastDeg: metrics.angleDeg,
              startClientX: e.clientX,
              startClientY: e.clientY,
              moved: false,
              pushed: false,
            };
            setIsDragging(true);
            setIsRotating(true);
            svgRef.current?.setPointerCapture?.(e.pointerId);
            return;
          }
        } else if (elKind === 'opening' && id) {
          const opening = plan.openings.find((o) => o.id === id);
          if (opening) {
            dragRef.current = {
              kind: 'rotate_opening',
              id,
              center: { x: opening.x, y: opening.y },
              startClientX: e.clientX,
              startClientY: e.clientY,
              moved: false,
              pushed: false,
            };
            setIsDragging(true);
            setIsRotating(true);
            svgRef.current?.setPointerCapture?.(e.pointerId);
            return;
          }
        } else if (elKind === 'label' && id) {
          const lbl = plan.labels.find((l) => l.id === id);
          if (lbl) {
            dragRef.current = {
              kind: 'rotate_label',
              id,
              center: { x: lbl.x, y: lbl.y },
              isNorthArrow: lbl.kind === 'north_arrow',
              startClientX: e.clientX,
              startClientY: e.clientY,
              moved: false,
              pushed: false,
            };
            setIsDragging(true);
            setIsRotating(true);
            svgRef.current?.setPointerCapture?.(e.pointerId);
            return;
          }
        } else if (elKind === 'pin' && id) {
          const pin = plan.postingPoints.find((p) => p.id === id);
          if (pin) {
            dragRef.current = {
              kind: 'rotate_pin',
              id,
              center: { x: pin.x, y: pin.y },
              startClientX: e.clientX,
              startClientY: e.clientY,
              moved: false,
              pushed: false,
            };
            setIsDragging(true);
            setIsRotating(true);
            svgRef.current?.setPointerCapture?.(e.pointerId);
            return;
          }
        }
      }

      const resizeEl = target.closest<SVGElement>('[data-resize-box]');
      if (resizeEl) {
        const [boxType, id] = (resizeEl.dataset.resizeBox ?? '').split(':') as [
          'room' | 'pillar' | 'ramp',
          string,
        ];
        const corner = (resizeEl.dataset.corner as ResizeCorner) ?? 'se';
        const box =
          boxType === 'room'
            ? plan.rooms.find((r) => r.id === id)
            : boxType === 'pillar'
              ? plan.pillars.find((p) => p.id === id)
              : plan.ramps.find((r) => r.id === id);
        if (box) {
          dragRef.current = {
            kind: 'resize_box',
            boxType,
            id,
            corner,
            orig: { x: box.x, y: box.y, w: box.w, h: box.h, rotation: box.rotation },
            minSize: boxType === 'pillar' ? 20 : 60,
            startClientX: e.clientX,
            startClientY: e.clientY,
            moved: false,
            pushed: false,
          };
          setIsDragging(true);
          svgRef.current?.setPointerCapture?.(e.pointerId);
          return;
        }
      }

      const wallEndEl = target.closest<SVGElement>('[data-wall-end]');
      if (wallEndEl) {
        const [id, endStr] = (wallEndEl.dataset.wallEnd ?? '').split(':');
        const wall = id ? plan.walls.find((w) => w.id === id) : undefined;
        if (wall && (endStr === '1' || endStr === '2')) {
          dragRef.current = {
            kind: 'wall_end',
            id: wall.id,
            end: endStr === '1' ? 1 : 2,
            orig: { x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2 },
            startClientX: e.clientX,
            startClientY: e.clientY,
            moved: false,
            pushed: false,
          };
          setIsDragging(true);
          svgRef.current?.setPointerCapture?.(e.pointerId);
          return;
        }
      }

      const roomPtEl = target.closest<SVGElement>('[data-room-pt]');
      if (roomPtEl) {
        const [roomId, idxStr] = (roomPtEl.dataset.roomPt ?? '').split(':');
        const idx = Number(idxStr);
        if (roomId && Number.isInteger(idx)) {
          dragRef.current = {
            kind: 'room_pt',
            roomId,
            idx,
            startClientX: e.clientX,
            startClientY: e.clientY,
            moved: false,
            pushed: false,
          };
          setIsDragging(true);
          svgRef.current?.setPointerCapture?.(e.pointerId);
          return;
        }
      }

      const roomMidEl = target.closest<SVGElement>('[data-room-mid]');
      if (roomMidEl) {
        const [roomId, segStr] = (roomMidEl.dataset.roomMid ?? '').split(':');
        const segIdx = Number(segStr);
        const room = roomId ? plan.rooms.find((r) => r.id === roomId) : undefined;
        if (room && isPolygonRoom(room) && room.points && Number.isInteger(segIdx)) {
          const a = room.points[segIdx];
          const b = room.points[(segIdx + 1) % room.points.length];
          if (a && b) {
            const midPt = {
              x: roundCoord((a.x + b.x) / 2),
              y: roundCoord((a.y + b.y) / 2),
            };
            onUpdatePlan((draft) => {
              const targetRoom = draft.rooms.find((r) => r.id === room.id);
              if (!targetRoom?.points) return;
              targetRoom.points.splice(segIdx + 1, 0, midPt);
              const bounds = computePolygonBounds(targetRoom.points);
              targetRoom.x = bounds.x;
              targetRoom.y = bounds.y;
              targetRoom.w = bounds.w;
              targetRoom.h = bounds.h;
            }, true);
            dragRef.current = {
              kind: 'room_pt',
              roomId: room.id,
              idx: segIdx + 1,
              startClientX: e.clientX,
              startClientY: e.clientY,
              moved: true,
              pushed: true,
            };
            setIsDragging(true);
            svgRef.current?.setPointerCapture?.(e.pointerId);
            return;
          }
        }
      }

      const routePtEl = target.closest<SVGElement>('[data-route-pt]');
      if (routePtEl) {
        const [routeId, idxStr] = (routePtEl.dataset.routePt ?? '').split(':');
        const idx = Number(idxStr);
        if (routeId && Number.isInteger(idx)) {
          dragRef.current = {
            kind: 'route_pt',
            routeId,
            idx,
            startClientX: e.clientX,
            startClientY: e.clientY,
            moved: false,
            pushed: false,
          };
          setIsDragging(true);
          svgRef.current?.setPointerCapture?.(e.pointerId);
          return;
        }
      }

      const routeMidEl = target.closest<SVGElement>('[data-route-mid]');
      if (routeMidEl) {
        const [routeId, segStr] = (routeMidEl.dataset.routeMid ?? '').split(':');
        const segIdx = Number(segStr);
        if (routeId && Number.isInteger(segIdx)) {
          onUpdatePlan((draft) => {
            const rt = draft.routes.find((r) => r.id === routeId);
            if (rt && rt.points[segIdx] && rt.points[segIdx + 1]) {
              rt.points.splice(segIdx + 1, 0, { x: pt.x, y: pt.y });
            }
          }, true);
          dragRef.current = {
            kind: 'route_pt',
            routeId,
            idx: segIdx + 1,
            startClientX: e.clientX,
            startClientY: e.clientY,
            moved: true,
            pushed: true,
          };
          setIsDragging(true);
          svgRef.current?.setPointerCapture?.(e.pointerId);
          return;
        }
      }

      const hit = target.closest<SVGElement>('[data-el-type]');
      if (hit) {
        const type = hit.dataset.elType as SelectionRef['type'];
        const id = hit.dataset.elId;
        if (type && id) {
          if (e.shiftKey) {
            const next = toggleSelectionItem(selectedItems, { type, id });
            onSelectItems(next);
            if (type === 'pin' && isSelectedItem(next, 'pin', id)) onFocusPin(id);
            return;
          }

          if (selectedItems.length > 1 && isSelectedItem(selectedItems, type, id)) {
            dragRef.current = {
              kind: 'group_move',
              items: [...selectedItems],
              clickedItem: { type, id },
              startRaw: rawPtFromPointerEvent(e),
              baselinePlan: cloneEvacuationPlan(plan),
              lastDx: 0,
              lastDy: 0,
              startClientX: e.clientX,
              startClientY: e.clientY,
              moved: false,
              pushed: false,
            };
            setIsDragging(true);
            svgRef.current?.setPointerCapture?.(e.pointerId);
            return;
          }

          onSelectItems([{ type, id }]);
          if (type === 'pin') onFocusPin(id);
          if (type === 'wall') {
            const wall = plan.walls.find((w) => w.id === id);
            if (wall) {
              dragRef.current = {
                kind: 'wall_move',
                id,
                startPt: pt,
                orig: { x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2 },
                startClientX: e.clientX,
                startClientY: e.clientY,
                moved: false,
                pushed: false,
              };
              setIsDragging(true);
              svgRef.current?.setPointerCapture?.(e.pointerId);
            }
          } else if (type !== 'route') {
            const item =
              type === 'room'
                ? plan.rooms.find((x) => x.id === id)
                : type === 'pillar'
                  ? plan.pillars.find((x) => x.id === id)
                  : type === 'ramp'
                    ? plan.ramps.find((x) => x.id === id)
                    : type === 'opening'
                      ? plan.openings.find((x) => x.id === id)
                      : type === 'symbol'
                        ? plan.symbols.find((x) => x.id === id)
                        : type === 'label'
                          ? plan.labels.find((x) => x.id === id)
                          : plan.postingPoints.find((x) => x.id === id);
            if (item) {
              const raw = rawPtFromPointerEvent(e);
              const w = 'w' in item ? item.w : 20;
              const h = 'h' in item ? item.h : 20;
              const roomItem = type === 'room' ? plan.rooms.find((x) => x.id === id) : undefined;
              const origPoints =
                roomItem && isPolygonRoom(roomItem) && roomItem.points
                  ? roomItem.points.map((p) => ({ x: p.x, y: p.y }))
                  : undefined;
              dragRef.current = {
                kind: 'move',
                selType: type,
                id,
                offsetX: raw.x - item.x,
                offsetY: raw.y - item.y,
                origX: item.x,
                origY: item.y,
                origAngle: 'angle' in item ? item.angle : undefined,
                origPoints,
                w,
                h,
                startClientX: e.clientX,
                startClientY: e.clientY,
                moved: false,
                pushed: false,
              };
              setIsDragging(true);
              svgRef.current?.setPointerCapture?.(e.pointerId);
            }
          }
          return;
        }
      }

      const startRaw = rawPtFromPointerEvent(e);
      dragRef.current = {
        kind: 'marquee',
        startRaw,
        additive: e.shiftKey,
        baseSelection: [...selectedItems],
        startClientX: e.clientX,
        startClientY: e.clientY,
        moved: false,
        pushed: false,
      };
      svgRef.current?.setPointerCapture?.(e.pointerId);
      return;
    }

    if (tool.kind === 'route') {
      if (!activeDrawingRoute) {
        setRouteDrag({
          startPt: pt,
          currentPt: pt,
          hasDragged: false,
          diagonal: e.shiftKey,
        });
        svgRef.current?.setPointerCapture?.(e.pointerId);
        return;
      }
      const prev = activeDrawingRoute[activeDrawingRoute.length - 1];
      if (!prev) return;
      const snap = findRouteSnapTarget(pt, plan);
      const next: EvacuationPoint = snap
        ? { x: snap.x, y: snap.y }
        : e.shiftKey
          ? pt
          : Math.abs(pt.x - prev.x) >= Math.abs(pt.y - prev.y)
            ? { x: pt.x, y: prev.y }
            : { x: prev.x, y: pt.y };

      if (next.x === prev.x && next.y === prev.y) {
        commitRoute(activeDrawingRoute, 'Traseu finalizat');
        return;
      }
      const segment = e.shiftKey ? [next] : buildOrthogonalRoute(prev, next).slice(1);
      const updated = [...activeDrawingRoute, ...segment];
      if (snap) {
        commitRoute(
          updated,
          snap.kind === 'route' ? 'Traseu conectat' : 'Traseu finalizat la destinație'
        );
        return;
      }
      setDrawingRoute(updated);
      return;
    }

    if (tool.kind === 'wall') {
      const raw = rawPtFromPointerEvent(e);
      const targets = collectWallSnapVertices(plan.rooms, plan.walls);
      let startPt = pt;
      let bestDist = WALL_CORNER_SNAP_THRESHOLD;
      for (const candidate of targets) {
        const d = Math.hypot(raw.x - candidate.x, raw.y - candidate.y);
        if (d < bestDist) {
          bestDist = d;
          startPt = {
            x: clamp(candidate.x, 20, CANVAS_WIDTH - 20),
            y: clamp(candidate.y, 20, CANVAS_HEIGHT - 20),
          };
        }
      }
      setWallDrag({ startPt, currentPt: startPt });
      svgRef.current?.setPointerCapture?.(e.pointerId);
      return;
    }

    if (tool.kind === 'room') {
      const style = ROOM_STYLES[tool.roomKind];
      const id = createElementId('r');
      const w = tool.roomKind === 'stairs' && tool.stairLayout === 'single' ? 100 : style.defaultW;
      const h = tool.roomKind === 'stairs' && tool.stairLayout === 'single' ? 160 : style.defaultH;
      const x = clamp(snapToGrid(pt.x - w / 2), 20, CANVAS_WIDTH - w - 20);
      const y = clamp(snapToGrid(pt.y - h / 2), 20, CANVAS_HEIGHT - h - 20);
      onUpdatePlan((draft) => {
        draft.rooms.push({
          id,
          x,
          y,
          w,
          h,
          label: style.labelRo,
          kind: tool.roomKind,
          stairLayout: tool.stairLayout,
        });
      }, true);
      onSelectItems([{ type: 'room', id }]);
      onSelectTool({ kind: 'select' });
      return;
    }

    if (tool.kind === 'pillar') {
      const id = createElementId('pl');
      onUpdatePlan((draft) => {
        draft.pillars.push({
          id,
          x: clamp(snapToGrid(pt.x - 10), 20, CANVAS_WIDTH - 40),
          y: clamp(snapToGrid(pt.y - 10), 20, CANVAS_HEIGHT - 40),
          w: 20,
          h: 20,
        });
      }, true);
      onSelectItems([{ type: 'pillar', id }]);
      onSelectTool({ kind: 'select' });
      return;
    }

    if (tool.kind === 'ramp') {
      const id = createElementId('rm');
      onUpdatePlan((draft) => {
        draft.ramps.push({
          id,
          x: clamp(snapToGrid(pt.x - 50), 20, CANVAS_WIDTH - 120),
          y: clamp(snapToGrid(pt.y - 30), 20, CANVAS_HEIGHT - 80),
          w: 100,
          h: 60,
          direction: placeFacing,
          label: 'Rampă',
        });
      }, true);
      onSelectItems([{ type: 'ramp', id }]);
      onSelectTool({ kind: 'select' });
      return;
    }

    if (tool.kind === 'label') {
      const id = createElementId('lb');
      onUpdatePlan((draft) => {
        draft.labels.push(
          tool.labelKind === 'north_arrow'
            ? { id, x: pt.x, y: pt.y, text: 'N', kind: 'north_arrow', rotation: placeFacing }
            : { id, x: pt.x, y: pt.y, text: 'Stradă / Zonă', size: 'md', kind: 'text' }
        );
      }, true);
      onSelectItems([{ type: 'label', id }]);
      onSelectTool({ kind: 'select' });
      return;
    }

    if (tool.kind === 'opening') {
      const raw = rawPtFromPointerEvent(e);
      const snapped = snapOpeningToNearestWall(raw, plan.rooms, plan.walls, placeAngle);
      const finalPt = snapped.snapped ? { x: snapped.x, y: snapped.y } : pt;
      const style = OPENING_STYLES[tool.openingKind];
      const id = createElementId('d');
      onUpdatePlan((draft) => {
        draft.openings.push({
          id,
          x: finalPt.x,
          y: finalPt.y,
          angle: snapped.angle,
          width: style.defaultWidth,
          kind: tool.openingKind,
          isExit: Boolean(tool.isExit) && tool.openingKind !== 'window',
        });
      }, true);
      onSelectItems([{ type: 'opening', id }]);
      onSelectTool({ kind: 'select' });
      return;
    }

    if (tool.kind === 'pin') {
      const id = createElementId('p');
      const idx = plan.postingPoints.length + 1;
      onUpdatePlan((draft) => {
        draft.postingPoints.push({
          id,
          x: pt.x,
          y: pt.y,
          label: `Afiș ${idx}`,
          facing: placeFacing,
        });
      }, true);
      onFocusPin(id);
      onSelectItems([{ type: 'pin', id }]);
      onSelectTool({ kind: 'select' });
      return;
    }

    if (tool.kind === 'symbol') {
      const def = SYMBOL_BY_KIND[tool.symbolKind];
      const id = createElementId('s');
      onUpdatePlan((draft) => {
        draft.symbols.push({
          id,
          x: pt.x,
          y: pt.y,
          kind: tool.symbolKind,
          label: def.defaultLabel,
        });
      }, true);
      onSelectItems([{ type: 'symbol', id }]);
      onSelectTool({ kind: 'select' });
      return;
    }

    if (tool.kind === 'inventory_symbol') {
      const symKind = syncedItemToSymbolKind(tool.item);
      const id = createElementId('s');
      onUpdatePlan((draft) => {
        draft.symbols.push({
          id,
          x: pt.x,
          y: pt.y,
          kind: symKind,
          label: tool.item.label,
          linkedInventoryId: tool.item.id,
          linkedInventoryKind: tool.item.source,
        });
      }, true);
      onSelectItems([{ type: 'symbol', id }]);
      onSelectTool({ kind: 'select' });
    }
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch' && touchPointersRef.current.has(e.pointerId)) {
      touchPointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
      if (touchPointersRef.current.size === 2 && pinchRef.current) {
        const pts = [...touchPointersRef.current.values()];
        const a = pts[0]!;
        const b = pts[1]!;
        const dist = Math.max(10, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY));
        const midX = (a.clientX + b.clientX) / 2;
        const midY = (a.clientY + b.clientY) / 2;
        const base = pinchRef.current;
        const scaleRatio = dist / base.distance;
        const anchorSvg = clientToSvgPoint(base.midClientX, base.midClientY, base.viewport);
        const zoomed = zoomViewportAtPoint(
          base.viewport,
          base.viewport.zoom * scaleRatio,
          anchorSvg
        );
        const svg = svgRef.current;
        if (svg) {
          const box = getViewportViewBox(zoomed);
          const rendered = getSvgRenderedRect(svg, box);
          const dxSvg =
            rendered.width > 0 ? ((base.midClientX - midX) / rendered.width) * box.w : 0;
          const dySvg =
            rendered.height > 0 ? ((base.midClientY - midY) / rendered.height) * box.h : 0;
          setViewport(panViewportBy(zoomed, dxSvg, dySvg));
        }
        return;
      }
    }

    const drag = dragRef.current;
    if (drag?.kind === 'pan') {
      const svg = svgRef.current;
      if (!svg) return;
      const box = getViewportViewBox(drag.startViewport);
      const rendered = getSvgRenderedRect(svg, box);
      if (rendered.width <= 0 || rendered.height <= 0) return;
      const dxSvg = ((drag.startClientX - e.clientX) / rendered.width) * box.w;
      const dySvg = ((drag.startClientY - e.clientY) / rendered.height) * box.h;
      setViewport(panViewportBy(drag.startViewport, dxSvg, dySvg));
      return;
    }

    const pt = ptFromPointerEvent(e);

    if (activeRouteDrag) {
      const moved =
        Math.hypot(pt.x - activeRouteDrag.startPt.x, pt.y - activeRouteDrag.startPt.y) >= 20;
      setRouteDrag({
        startPt: activeRouteDrag.startPt,
        currentPt: pt,
        hasDragged: activeRouteDrag.hasDragged || moved,
        diagonal: e.shiftKey,
      });
      setHoverPoint(pt);
      return;
    }

    if (activeWallDrag) {
      const raw = rawPtFromPointerEvent(e);
      if (
        Math.hypot(raw.x - activeWallDrag.startPt.x, raw.y - activeWallDrag.startPt.y) <
        WALL_MIN_LENGTH
      ) {
        setWallDrag({ startPt: activeWallDrag.startPt, currentPt: activeWallDrag.startPt });
        setHoverPoint(activeWallDrag.startPt);
        return;
      }
      const next = computeWallEndpointResize(
        {
          x1: activeWallDrag.startPt.x,
          y1: activeWallDrag.startPt.y,
          x2: activeWallDrag.currentPt.x,
          y2: activeWallDrag.currentPt.y,
        },
        2,
        raw,
        {
          freeAngle: e.altKey,
          snapTargets: collectWallSnapVertices(plan.rooms, plan.walls),
        }
      );
      const nextPt = { x: next.x2, y: next.y2 };
      setWallDrag({ startPt: activeWallDrag.startPt, currentPt: nextPt });
      setHoverPoint(nextPt);
      return;
    }

    if (!isSelect) {
      const nextHover = tool.kind === 'opening' ? rawPtFromPointerEvent(e) : pt;
      setHoverPoint((prev) =>
        prev && prev.x === nextHover.x && prev.y === nextHover.y ? prev : nextHover
      );
      return;
    }

    if (!drag) return;

    if (!drag.moved) {
      const pointerDelta = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
      if (pointerDelta < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
    }

    if (drag.kind === 'marquee') {
      const raw = rawPtFromPointerEvent(e);
      const rect = normalizeMarqueeRect(drag.startRaw, raw);
      setMarqueeRect(rect);
      const hits = findElementsInMarquee(plan, rect);
      onSelectItems(drag.additive ? mergeSelectionItems(drag.baseSelection, hits) : hits);
      return;
    }

    if (drag.kind === 'group_move') {
      const raw = rawPtFromPointerEvent(e);
      const rawDx = raw.x - drag.startRaw.x;
      const rawDy = raw.y - drag.startRaw.y;
      const snappedDx = e.altKey ? roundCoord(rawDx) : snapToGrid(rawDx);
      const snappedDy = e.altKey ? roundCoord(rawDy) : snapToGrid(rawDy);
      const clamped = clampGroupDelta(drag.baselinePlan, drag.items, snappedDx, snappedDy);
      if (clamped.dx === drag.lastDx && clamped.dy === drag.lastDy) return;
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      drag.lastDx = clamped.dx;
      drag.lastDy = clamped.dy;
      onUpdatePlan((draft) => {
        translateElementsFromBaseline(draft, drag.baselinePlan, drag.items, clamped.dx, clamped.dy);
      });
      return;
    }

    if (drag.kind === 'opening_end') {
      const raw = rawPtFromPointerEvent(e);
      const resized = computeOpeningEndpointResize(drag.orig, drag.handle, raw);
      const currentOp = plan.openings.find((o) => o.id === drag.id);
      if (
        !currentOp ||
        (currentOp.x === resized.x &&
          currentOp.y === resized.y &&
          currentOp.width === resized.width)
      ) {
        return;
      }
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        const target = draft.openings.find((o) => o.id === drag.id);
        if (target) {
          target.x = resized.x;
          target.y = resized.y;
          target.width = resized.width;
        }
      });
      return;
    }

    if (drag.kind === 'rotate_box') {
      const raw = rawPtFromPointerEvent(e);
      const nextRot = computeBoxRotationFromPointer(drag.center, raw, { freeAngle: e.altKey });
      const currentBox = (
        drag.boxType === 'room' ? plan.rooms : drag.boxType === 'pillar' ? plan.pillars : plan.ramps
      ).find((item) => item.id === drag.id);
      if (!currentBox || (currentBox.rotation ?? 0) === nextRot) {
        return;
      }
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        const list =
          drag.boxType === 'room'
            ? draft.rooms
            : drag.boxType === 'pillar'
              ? draft.pillars
              : draft.ramps;
        const target = list.find((item) => item.id === drag.id);
        if (target) {
          target.rotation = nextRot === 0 ? undefined : nextRot;
        }
      });
      return;
    }

    if (drag.kind === 'rotate_polygon') {
      const raw = rawPtFromPointerEvent(e);
      const curDeg = (Math.atan2(raw.y - drag.center.y, raw.x - drag.center.x) * 180) / Math.PI;
      const rawDelta = normalizeAngleDeg(curDeg - drag.startPointerDeg);
      const deltaDeg = e.altKey
        ? Math.round(rawDelta) % 360
        : snapAngleDeg(rawDelta, ANGLE_SNAP_STEP);
      if (deltaDeg === drag.lastDeltaDeg) return;
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      drag.lastDeltaDeg = deltaDeg;
      setPolygonRotateDeg(deltaDeg);
      const rotated = rotatePolygonRoom(drag.origPoints, deltaDeg);
      onUpdatePlan((draft) => {
        const target = draft.rooms.find((r) => r.id === drag.id);
        if (!target) return;
        target.x = rotated.x;
        target.y = rotated.y;
        target.w = rotated.w;
        target.h = rotated.h;
        target.points = rotated.points;
        target.rotation = undefined;
      });
      return;
    }

    if (drag.kind === 'rotate_wall') {
      const raw = rawPtFromPointerEvent(e);
      const nextDeg = computeBoxRotationFromPointer(drag.center, raw, { freeAngle: e.altKey });
      if (nextDeg === drag.lastDeg) return;
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      drag.lastDeg = nextDeg;
      const next = setWallAngleAndLength(drag.orig, nextDeg, drag.length);
      onUpdatePlan((draft) => {
        const target = draft.walls.find((w) => w.id === drag.id);
        if (!target) return;
        target.x1 = next.x1;
        target.y1 = next.y1;
        target.x2 = next.x2;
        target.y2 = next.y2;
      });
      return;
    }

    if (drag.kind === 'rotate_opening') {
      const raw = rawPtFromPointerEvent(e);
      const nextDeg = computeBoxRotationFromPointer(drag.center, raw, { freeAngle: e.altKey });
      const currentOp = plan.openings.find((o) => o.id === drag.id);
      if (!currentOp || currentOp.angle === nextDeg) return;
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        const target = draft.openings.find((o) => o.id === drag.id);
        if (target) target.angle = nextDeg;
      });
      return;
    }

    if (drag.kind === 'rotate_label') {
      const raw = rawPtFromPointerEvent(e);
      const nextDeg = computeBoxRotationFromPointer(drag.center, raw, { freeAngle: e.altKey });
      const currentLbl = plan.labels.find((l) => l.id === drag.id);
      if (!currentLbl || (currentLbl.rotation ?? 0) === nextDeg) return;
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        const target = draft.labels.find((l) => l.id === drag.id);
        if (target) {
          target.rotation = drag.isNorthArrow ? nextDeg : nextDeg === 0 ? undefined : nextDeg;
        }
      });
      return;
    }

    if (drag.kind === 'rotate_pin') {
      const raw = rawPtFromPointerEvent(e);
      const nextFacing = (computeBoxRotationFromPointer(drag.center, raw, { angleStep: 90 }) %
        360) as EvacuationDirection;
      const currentPin = plan.postingPoints.find((p) => p.id === drag.id);
      if (!currentPin || currentPin.facing === nextFacing) return;
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        const target = draft.postingPoints.find((p) => p.id === drag.id);
        if (target) target.facing = nextFacing;
      });
      return;
    }

    if (drag.kind === 'resize_box') {
      const raw = rawPtFromPointerEvent(e);
      let {
        x: nx,
        y: ny,
        w: nw,
        h: nh,
      } = computeRotatedBoxResize(drag.orig, drag.corner, raw, drag.minSize);

      const currentBox = (
        drag.boxType === 'room' ? plan.rooms : drag.boxType === 'pillar' ? plan.pillars : plan.ramps
      ).find((item) => item.id === drag.id);
      if (!currentBox) return;

      if (drag.boxType === 'pillar' && 'shape' in currentBox && currentBox.shape === 'round') {
        const fromWest = drag.corner.includes('w');
        const fromNorth = drag.corner.includes('n');
        const maxW = fromWest ? drag.orig.x + drag.orig.w - 20 : CANVAS_WIDTH - 20 - drag.orig.x;
        const maxH = fromNorth ? drag.orig.y + drag.orig.h - 20 : CANVAS_HEIGHT - 20 - drag.orig.y;
        const size = clamp(
          Math.max(nw, nh),
          drag.minSize,
          Math.max(drag.minSize, Math.min(maxW, maxH))
        );
        nx = fromWest ? drag.orig.x + drag.orig.w - size : drag.orig.x;
        ny = fromNorth ? drag.orig.y + drag.orig.h - size : drag.orig.y;
        nw = size;
        nh = size;
      }

      if (
        currentBox.x === nx &&
        currentBox.y === ny &&
        currentBox.w === nw &&
        currentBox.h === nh
      ) {
        return;
      }

      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        const list =
          drag.boxType === 'room'
            ? draft.rooms
            : drag.boxType === 'pillar'
              ? draft.pillars
              : draft.ramps;
        const target = list.find((item) => item.id === drag.id);
        if (target) {
          target.x = nx;
          target.y = ny;
          target.w = nw;
          target.h = nh;
        }
      });
      return;
    }

    if (drag.kind === 'wall_end') {
      const currentWall = plan.walls.find((w) => w.id === drag.id);
      if (!currentWall) return;
      const raw = rawPtFromPointerEvent(e);
      const next = computeWallEndpointResize(drag.orig, drag.end, raw, {
        freeAngle: e.altKey,
        snapTargets: collectWallSnapVertices(plan.rooms, plan.walls, drag.id),
      });
      if (
        currentWall.x1 === next.x1 &&
        currentWall.y1 === next.y1 &&
        currentWall.x2 === next.x2 &&
        currentWall.y2 === next.y2
      ) {
        return;
      }

      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        const wall = draft.walls.find((w) => w.id === drag.id);
        if (!wall) return;
        wall.x1 = next.x1;
        wall.y1 = next.y1;
        wall.x2 = next.x2;
        wall.y2 = next.y2;
      });
      return;
    }

    if (drag.kind === 'wall_move') {
      const dx = pt.x - drag.startPt.x;
      const dy = pt.y - drag.startPt.y;
      const nx1 = clamp(drag.orig.x1 + dx, 20, CANVAS_WIDTH - 20);
      const ny1 = clamp(drag.orig.y1 + dy, 20, CANVAS_HEIGHT - 20);
      const nx2 = clamp(drag.orig.x2 + dx, 20, CANVAS_WIDTH - 20);
      const ny2 = clamp(drag.orig.y2 + dy, 20, CANVAS_HEIGHT - 20);
      const currentWall = plan.walls.find((w) => w.id === drag.id);
      if (
        !currentWall ||
        (currentWall.x1 === nx1 &&
          currentWall.y1 === ny1 &&
          currentWall.x2 === nx2 &&
          currentWall.y2 === ny2)
      ) {
        return;
      }
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        const wall = draft.walls.find((w) => w.id === drag.id);
        if (!wall) return;
        wall.x1 = nx1;
        wall.y1 = ny1;
        wall.x2 = nx2;
        wall.y2 = ny2;
      });
      return;
    }

    if (drag.kind === 'room_pt') {
      const raw = rawPtFromPointerEvent(e);
      let nextPt: EvacuationPoint;
      if (e.altKey) {
        nextPt = {
          x: clamp(roundCoord(raw.x), 20, CANVAS_WIDTH - 20),
          y: clamp(roundCoord(raw.y), 20, CANVAS_HEIGHT - 20),
        };
      } else {
        nextPt = pt;
        const targets = collectWallSnapVertices(plan.rooms, plan.walls, undefined, {
          roomId: drag.roomId,
          idx: drag.idx,
        });
        let bestDist = WALL_CORNER_SNAP_THRESHOLD;
        for (const candidate of targets) {
          const d = Math.hypot(raw.x - candidate.x, raw.y - candidate.y);
          if (d < bestDist) {
            bestDist = d;
            nextPt = {
              x: clamp(roundCoord(candidate.x), 20, CANVAS_WIDTH - 20),
              y: clamp(roundCoord(candidate.y), 20, CANVAS_HEIGHT - 20),
            };
          }
        }
      }
      const currentPt = plan.rooms.find((r) => r.id === drag.roomId)?.points?.[drag.idx];
      if (!currentPt || (currentPt.x === nextPt.x && currentPt.y === nextPt.y)) return;
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        const room = draft.rooms.find((r) => r.id === drag.roomId);
        if (!room?.points?.[drag.idx]) return;
        room.points[drag.idx] = nextPt;
        const bounds = computePolygonBounds(room.points);
        room.x = bounds.x;
        room.y = bounds.y;
        room.w = bounds.w;
        room.h = bounds.h;
      });
      return;
    }

    if (drag.kind === 'route_pt') {
      const nextPt = e.altKey
        ? {
            x: clamp(roundCoord(rawPtFromPointerEvent(e).x), 20, CANVAS_WIDTH - 20),
            y: clamp(roundCoord(rawPtFromPointerEvent(e).y), 20, CANVAS_HEIGHT - 20),
          }
        : pt;
      const currentPt = plan.routes.find((r) => r.id === drag.routeId)?.points[drag.idx];
      if (!currentPt || (currentPt.x === nextPt.x && currentPt.y === nextPt.y)) return;
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        const rt = draft.routes.find((r) => r.id === drag.routeId);
        const point = rt?.points[drag.idx];
        if (point) {
          point.x = nextPt.x;
          point.y = nextPt.y;
        }
      });
      return;
    }

    if (drag.kind === 'move') {
      const raw = rawPtFromPointerEvent(e);
      if (drag.selType === 'room' && drag.origPoints) {
        const rawDx = raw.x - drag.origX - drag.offsetX;
        const rawDy = raw.y - drag.origY - drag.offsetY;
        const dx = e.altKey ? roundCoord(rawDx) : snapToGrid(rawDx);
        const dy = e.altKey ? roundCoord(rawDy) : snapToGrid(rawDy);
        const moved = translatePolygonPoints(drag.origPoints, dx, dy);
        const currentRoom = plan.rooms.find((x) => x.id === drag.id);
        if (
          !currentRoom ||
          (currentRoom.x === moved.x &&
            currentRoom.y === moved.y &&
            currentRoom.points?.length === moved.points.length &&
            currentRoom.points.every(
              (p, i) => p.x === moved.points[i]?.x && p.y === moved.points[i]?.y
            ))
        ) {
          return;
        }
        if (!drag.pushed) {
          onPushHistory();
          drag.pushed = true;
        }
        onUpdatePlan((draft) => {
          const item = draft.rooms.find((x) => x.id === drag.id);
          if (item) {
            item.x = moved.x;
            item.y = moved.y;
            item.w = moved.w;
            item.h = moved.h;
            item.points = moved.points;
          }
        });
        return;
      }
      const symbol =
        drag.selType === 'symbol' ? plan.symbols.find((s) => s.id === drag.id) : undefined;
      const inset = symbol ? symbolCanvasInset(symbol.kind) : 20;
      let nx = clamp(snapToGrid(raw.x - drag.offsetX), inset, CANVAS_WIDTH - drag.w - 20);
      let ny = clamp(snapToGrid(raw.y - drag.offsetY), 20, CANVAS_HEIGHT - drag.h - 20);
      let nextAngle: number | null = null;

      if (drag.selType === 'opening') {
        const existing = plan.openings.find((o) => o.id === drag.id);
        const rawCenter = {
          x: clamp(raw.x - drag.offsetX, 20, CANVAS_WIDTH - 20),
          y: clamp(raw.y - drag.offsetY, 20, CANVAS_HEIGHT - 20),
        };
        const snapped = snapOpeningToNearestWall(
          rawCenter,
          plan.rooms,
          plan.walls,
          existing?.angle ?? 0
        );
        if (snapped.snapped) {
          nx = snapped.x;
          ny = snapped.y;
        }
        nextAngle = snapped.angle;
      }

      const currentItem =
        drag.selType === 'room'
          ? plan.rooms.find((x) => x.id === drag.id)
          : drag.selType === 'pillar'
            ? plan.pillars.find((x) => x.id === drag.id)
            : drag.selType === 'ramp'
              ? plan.ramps.find((x) => x.id === drag.id)
              : drag.selType === 'opening'
                ? plan.openings.find((x) => x.id === drag.id)
                : drag.selType === 'symbol'
                  ? symbol
                  : drag.selType === 'label'
                    ? plan.labels.find((x) => x.id === drag.id)
                    : plan.postingPoints.find((x) => x.id === drag.id);
      if (
        !currentItem ||
        (currentItem.x === nx &&
          currentItem.y === ny &&
          (nextAngle == null || !('angle' in currentItem) || currentItem.angle === nextAngle))
      ) {
        return;
      }

      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        if (drag.selType === 'room') {
          const item = draft.rooms.find((x) => x.id === drag.id);
          if (item) {
            item.x = nx;
            item.y = ny;
          }
        } else if (drag.selType === 'pillar') {
          const item = draft.pillars.find((x) => x.id === drag.id);
          if (item) {
            item.x = nx;
            item.y = ny;
          }
        } else if (drag.selType === 'ramp') {
          const item = draft.ramps.find((x) => x.id === drag.id);
          if (item) {
            item.x = nx;
            item.y = ny;
          }
        } else if (drag.selType === 'opening') {
          const item = draft.openings.find((x) => x.id === drag.id);
          if (item) {
            item.x = nx;
            item.y = ny;
            if (nextAngle != null) item.angle = nextAngle;
          }
        } else if (drag.selType === 'symbol') {
          const item = draft.symbols.find((x) => x.id === drag.id);
          if (item) {
            item.x = nx;
            item.y = ny;
          }
        } else if (drag.selType === 'label') {
          const item = draft.labels.find((x) => x.id === drag.id);
          if (item) {
            item.x = nx;
            item.y = ny;
          }
        } else if (drag.selType === 'pin') {
          const item = draft.postingPoints.find((x) => x.id === drag.id);
          if (item) {
            item.x = nx;
            item.y = ny;
          }
        }
      });
    }
  };

  const endInteraction = (e?: PointerEvent<SVGSVGElement>) => {
    if (e?.pointerType === 'touch') {
      touchPointersRef.current.delete(e.pointerId);
      if (touchPointersRef.current.size < 2) {
        pinchRef.current = null;
      }
    }

    if (activeRouteDrag) {
      const rd = activeRouteDrag;
      setRouteDrag(null);
      if (rd.hasDragged) {
        const snap = findRouteSnapTarget(rd.currentPt, plan);
        const end = snap ? { x: snap.x, y: snap.y } : rd.currentPt;
        const pts =
          rd.diagonal || e?.shiftKey ? [rd.startPt, end] : buildOrthogonalRoute(rd.startPt, end);
        if (pts.length >= 2) {
          commitRoute(
            pts,
            snap
              ? snap.kind === 'route'
                ? 'Traseu conectat'
                : 'Traseu finalizat la destinație'
              : 'Traseu adăugat'
          );
          return;
        }
      } else {
        setDrawingRoute([rd.startPt]);
        return;
      }
    }

    if (activeWallDrag) {
      const wd = activeWallDrag;
      setWallDrag(null);
      const dist = Math.hypot(wd.currentPt.x - wd.startPt.x, wd.currentPt.y - wd.startPt.y);
      const endPt =
        dist >= 20
          ? wd.currentPt
          : { x: clamp(wd.startPt.x + 120, 20, CANVAS_WIDTH - 20), y: wd.startPt.y };
      const id = createElementId('w');
      onUpdatePlan((draft) => {
        draft.walls.push({
          id,
          x1: wd.startPt.x,
          y1: wd.startPt.y,
          x2: endPt.x,
          y2: endPt.y,
          thickness: 4,
        });
      }, true);
      onSelectItems([{ type: 'wall', id }]);
      onSelectTool({ kind: 'select' });
      return;
    }

    if (dragRef.current) {
      const finished = dragRef.current;
      dragRef.current = null;
      setIsDragging(false);
      setIsRotating(false);
      setPolygonRotateDeg(null);
      setIsPanning(false);
      if (finished.kind === 'marquee') {
        setMarqueeRect(null);
        if (!finished.moved && !finished.additive) {
          onSelectItems([]);
        }
      } else if (finished.kind === 'group_move' && !finished.moved) {
        onSelectItems([finished.clickedItem]);
        if (finished.clickedItem.type === 'pin') {
          onFocusPin(finished.clickedItem.id);
        }
      }
    }
  };

  const handleContextMenu = (e: MouseEvent<SVGSVGElement>) => {
    e.preventDefault();
    if (tool.kind === 'route' && activeDrawingRoute) {
      commitRoute(activeDrawingRoute, 'Traseu finalizat');
      return;
    }
    const target = e.target as Element;
    const hit = target.closest<SVGElement>('[data-el-type]');
    if (hit) {
      const type = hit.dataset.elType as SelectionRef['type'];
      const id = hit.dataset.elId;
      if (type && id && !isSelectedItem(selectedItems, type, id)) {
        onSelectItems([{ type, id }]);
      }
    }
    onOpenContextMenu(e.clientX, e.clientY);
  };

  const handleDoubleClick = (e: MouseEvent<SVGSVGElement>) => {
    if (tool.kind === 'route' && activeDrawingRoute) {
      commitRoute(activeDrawingRoute, 'Traseu finalizat');
      return;
    }
    if (isSelect) {
      const target = e.target as Element;
      const roomPtEl = target.closest<SVGElement>('[data-room-pt]');
      if (roomPtEl) {
        const [roomId, idxStr] = (roomPtEl.dataset.roomPt ?? '').split(':');
        const idx = Number(idxStr);
        const room = roomId ? plan.rooms.find((r) => r.id === roomId) : undefined;
        if (room && isPolygonRoom(room) && room.points && Number.isInteger(idx)) {
          if (room.points.length <= 3) {
            onToast('O încăpere necesită cel puțin 3 colțuri');
            return;
          }
          onUpdatePlan((draft) => {
            const targetRoom = draft.rooms.find((r) => r.id === room.id);
            if (!targetRoom?.points || targetRoom.points.length <= 3) return;
            targetRoom.points.splice(idx, 1);
            const bounds = computePolygonBounds(targetRoom.points);
            targetRoom.x = bounds.x;
            targetRoom.y = bounds.y;
            targetRoom.w = bounds.w;
            targetRoom.h = bounds.h;
          }, true);
          onToast('Colț șters');
        }
        return;
      }

      const routePtEl = target.closest<SVGElement>('[data-route-pt]');
      if (routePtEl) {
        const [routeId, idxStr] = (routePtEl.dataset.routePt ?? '').split(':');
        const idx = Number(idxStr);
        const route = routeId ? plan.routes.find((r) => r.id === routeId) : undefined;
        if (route && Number.isInteger(idx) && idx >= 0 && idx < route.points.length) {
          if (route.points.length <= 2) {
            onToast('Un traseu necesită cel puțin 2 puncte');
            return;
          }
          onUpdatePlan((draft) => {
            const targetRoute = draft.routes.find((r) => r.id === route.id);
            if (!targetRoute || targetRoute.points.length <= 2) return;
            targetRoute.points.splice(idx, 1);
          }, true);
          onToast('Punct șters');
        }
      }
    }
  };

  const hintText = (() => {
    if (tool.kind === 'select') {
      return 'Trage pe fundal pentru a selecta mai multe elemente (sau Shift+click). Trage capetele albastre pentru redimensionare. Click dreapta pentru Duplică, Copiază sau Șterge.';
    }
    if (tool.kind === 'route') {
      return 'Traseu verde: trage direct (cot la 90°, ține Shift pentru diagonală) sau click pentru colțuri multiple (click dreapta finalizează).';
    }
    if (tool.kind === 'wall') {
      return 'Perete liber: trage la orice unghi (pași de 5°; ține Alt pentru unghi liber) sau click pentru un perete standard.';
    }
    if (tool.kind === 'opening') {
      return 'Plasează deschidere: apropie cursorul de un perete (se aliniază automat la unghi) sau apasă R / Shift+R, apoi click.';
    }
    if (tool.kind === 'pin') {
      return 'Punct „Vă aflați aici”: apasă R pentru direcția privitorului, apoi click pe peretele unde va fi montat afișul.';
    }
    if (tool.kind === 'inventory_symbol') {
      return `Plasează mijloc de apărare: click pe schiță pentru a amplasa „${tool.item.label}”.`;
    }
    return 'Plasează element: mișcă cursorul pe schiță pentru previzualizare, apoi click. Esc revine la selecție.';
  })();

  const elPointerEvents = isSelect && !spaceHeld ? 'auto' : 'none';
  const dragCursor = isPanning
    ? 'grabbing'
    : spaceHeld
      ? 'grab'
      : isDragging
        ? 'grabbing'
        : isSelect
          ? 'grab'
          : 'crosshair';

  const selected = selectedItems.length === 1 ? selectedItems[0]! : null;

  const selectedPolygonRoom =
    isSelect && selected?.type === 'room'
      ? (() => {
          const r = plan.rooms.find((x) => x.id === selected.id);
          return r && isPolygonRoom(r) ? r : null;
        })()
      : null;

  const selectedBox = (() => {
    if (!isSelect || !selected) return null;
    if (selected.type === 'room') {
      const r = plan.rooms.find((x) => x.id === selected.id);
      return r && !isPolygonRoom(r)
        ? {
            boxType: 'room' as const,
            id: r.id,
            x: r.x,
            y: r.y,
            w: r.w,
            h: r.h,
            rotation: r.rotation ?? 0,
          }
        : null;
    }
    if (selected.type === 'pillar') {
      const p = plan.pillars.find((x) => x.id === selected.id);
      return p
        ? {
            boxType: 'pillar' as const,
            id: p.id,
            x: p.x,
            y: p.y,
            w: p.w,
            h: p.h,
            rotation: p.rotation ?? 0,
            round: p.shape === 'round',
          }
        : null;
    }
    if (selected.type === 'ramp') {
      const r = plan.ramps.find((x) => x.id === selected.id);
      return r
        ? {
            boxType: 'ramp' as const,
            id: r.id,
            x: r.x,
            y: r.y,
            w: r.w,
            h: r.h,
            rotation: r.rotation ?? 0,
          }
        : null;
    }
    return null;
  })();

  const selectedOpening =
    isSelect && selected?.type === 'opening'
      ? (plan.openings.find((o) => o.id === selected.id) ?? null)
      : null;

  const selectedWall =
    isSelect && selected?.type === 'wall'
      ? (plan.walls.find((w) => w.id === selected.id) ?? null)
      : null;

  const selectedLabel =
    isSelect && selected?.type === 'label'
      ? (plan.labels.find((l) => l.id === selected.id) ?? null)
      : null;

  const selectedPin =
    isSelect && selected?.type === 'pin'
      ? (plan.postingPoints.find((p) => p.id === selected.id) ?? null)
      : null;

  const viewBox = getViewportViewBox(viewport);
  const zoomPercent = Math.round(viewport.zoom * 100);
  const isDefaultViewport = viewport.zoom === 1 && viewport.panX === 0 && viewport.panY === 0;

  return (
    <main
      ref={stageRef}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center overflow-hidden bg-background p-2 md:p-3"
      aria-label="Zonă de desenare plan"
    >
      {!isTouchDevice && (
        <div className="mb-2 hidden w-full items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-1 text-xs text-muted-foreground md:flex">
          <span>{hintText}</span>
          {activeDrawingRoute && activeDrawingRoute.length >= 2 && (
            <Button
              type="button"
              size="xs"
              onClick={() => commitRoute(activeDrawingRoute, 'Traseu finalizat')}
            >
              Finalizează traseul
            </Button>
          )}
        </div>
      )}

      {isTouchDevice && activeDrawingRoute && activeDrawingRoute.length >= 2 && (
        <div className="mb-2 flex w-full justify-end">
          <Button
            type="button"
            size="sm"
            onClick={() => commitRoute(activeDrawingRoute, 'Traseu finalizat')}
          >
            Finalizează traseul
          </Button>
        </div>
      )}

      <div className="flex min-h-0 w-full flex-1 items-center justify-center [container-type:size]">
        <div
          className="evp-canvas-frame"
          style={{
            width: 'min(100cqw, calc(100cqh * 860 / 560))',
            height: 'min(100cqh, calc(100cqw * 560 / 860))',
          }}
        >
          <svg
            ref={svgRef}
            className="evp-canvas-svg h-full w-full"
            data-replay-mask=""
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
            preserveAspectRatio="xMidYMid meet"
            style={{
              cursor: isPanning
                ? 'grabbing'
                : spaceHeld
                  ? 'grab'
                  : isDragging
                    ? 'grabbing'
                    : isSelect
                      ? 'default'
                      : 'crosshair',
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            onLostPointerCapture={endInteraction}
            onPointerLeave={() => {
              if (!activeRouteDrag && !activeWallDrag) setHoverPoint(null);
            }}
            onContextMenu={handleContextMenu}
            onDoubleClick={handleDoubleClick}
          >
            <defs>
              <pattern id="evp-grid-20" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e4eae5" strokeWidth="1" />
              </pattern>
              <pattern id="evp-grid-100" width="100" height="100" patternUnits="userSpaceOnUse">
                <rect width="100" height="100" fill="url(#evp-grid-20)" />
                <path d="M 100 0 L 0 0 0 100" fill="none" stroke="#cfd9d1" strokeWidth="1" />
              </pattern>
              <marker
                id="evp-arrow-green"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill={ISO_COLORS.green} />
              </marker>
            </defs>

            <rect
              x={0}
              y={0}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              fill="url(#evp-grid-100)"
              stroke="#d4ddd5"
              strokeWidth={1}
            />

            {trace.dataUrl && trace.visible && (
              <image
                href={trace.dataUrl}
                x={20}
                y={20}
                width={CANVAS_WIDTH - 40}
                height={CANVAS_HEIGHT - 40}
                opacity={trace.opacity}
                preserveAspectRatio="xMidYMid meet"
                pointerEvents="none"
              />
            )}

            <CanvasSceneElements
              plan={plan}
              isSelect={isSelect}
              selectedItems={selectedItems}
              elPointerEvents={elPointerEvents}
              dragCursor={dragCursor}
            />

            <CanvasSelectionOverlay
              plan={plan}
              selectedItems={selectedItems}
              selectedBox={selectedBox}
              selectedPolygonRoom={selectedPolygonRoom}
              selectedOpening={selectedOpening}
              selectedWall={selectedWall}
              selectedLabel={selectedLabel}
              selectedPin={selectedPin}
              polygonRotateDeg={polygonRotateDeg}
              marqueeRect={marqueeRect}
              isDragging={isDragging}
              isRotating={isRotating}
              zoom={viewport.zoom}
            />

            {!isSelect && (
              <CanvasPlacementGhosts
                plan={plan}
                tool={tool}
                placeAngle={placeAngle}
                placeFacing={placeFacing}
                hoverPoint={hoverPoint}
                shiftHeld={shiftHeld}
                activeRouteDrag={activeRouteDrag}
                activeDrawingRoute={activeDrawingRoute}
                activeWallDrag={activeWallDrag}
              />
            )}
          </svg>
        </div>
      </div>

      <div
        data-testid="evacuation-canvas-zoom-controls"
        className="absolute right-4 bottom-4 z-10 inline-flex items-center gap-1 rounded-lg border border-border bg-card/95 p-1 shadow-sm backdrop-blur-xs"
        role="group"
        aria-label="Zoom schiță"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Micșorează schița"
          disabled={viewport.zoom <= MIN_CANVAS_ZOOM}
          onClick={() => zoomByStep(-ZOOM_BUTTON_STEP)}
        >
          <Minus className="size-3.5" aria-hidden="true" />
        </Button>
        <span
          data-testid="evacuation-canvas-zoom-value"
          className="min-w-11 text-center text-xs font-medium text-foreground tabular-nums"
        >
          {zoomPercent}%
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Mărește schița"
          disabled={viewport.zoom >= MAX_CANVAS_ZOOM}
          onClick={() => zoomByStep(ZOOM_BUTTON_STEP)}
        >
          <Plus className="size-3.5" aria-hidden="true" />
        </Button>
        <div className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={isDefaultViewport}
          onClick={resetViewport}
        >
          Potrivește
        </Button>
      </div>
    </main>
  );
}
