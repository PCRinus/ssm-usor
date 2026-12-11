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
  buildOrthogonalRoute,
  type CanvasViewport,
  clamp,
  computeOpeningEndpointResize,
  computeWallEndpointResize,
  DEFAULT_CANVAS_VIEWPORT,
  findRouteSnapTarget,
  getOpeningEndpoints,
  getViewportViewBox,
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  panViewportBy,
  snapOpeningToNearestWall,
  snapToGrid,
  zoomViewportAtPoint,
} from '../geometry';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type EvacuationDirection,
  type EvacuationOpening,
  type EvacuationPlanScene,
  type EvacuationPoint,
} from '../schema';
import { ISO_COLORS, OPENING_STYLES, ROOM_STYLES, SYMBOL_BY_KIND } from '../symbols';
import { VectorPrimitivesGroup } from './SymbolSvg';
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
  selected: SelectionRef | null;
  placeOrientation: 'h' | 'v';
  placeFacing: EvacuationDirection;
  trace: TraceUnderlayState;
  isTouchDevice?: boolean;
  onSelect: (sel: SelectionRef | null) => void;
  onFocusPin: (pinId: string) => void;
  onSelectTool: (tool: EditorTool) => void;
  onPushHistory: () => void;
  onUpdatePlan: (
    updater: (draft: EvacuationPlanScene) => void,
    recordHistory?: PlanHistoryMode
  ) => void;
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
      orig: { x: number; y: number; w: number; h: number };
      minSize: number;
      startClientX: number;
      startClientY: number;
      moved: boolean;
      pushed: boolean;
    }
  | {
      kind: 'opening_end';
      id: string;
      handle: 'start' | 'end';
      orig: { x: number; y: number; orientation: 'h' | 'v'; width: number };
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
      origOrientation?: 'h' | 'v';
      w: number;
      h: number;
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
    };

function OpeningGeometrySvg({
  opening,
  isSelected = false,
  isGhost = false,
}: {
  opening: Pick<EvacuationOpening, 'kind' | 'width' | 'isExit' | 'flipSwing'>;
  isSelected?: boolean;
  isGhost?: boolean;
}) {
  const len = opening.width;
  const sw = opening.flipSwing ? -1 : 1;
  const stroke = isGhost
    ? opening.isExit
      ? ISO_COLORS.green
      : ISO_COLORS.blue
    : isSelected
      ? ISO_COLORS.blue
      : opening.isExit
        ? ISO_COLORS.green
        : opening.kind === 'fire_rated'
          ? ISO_COLORS.red
          : '#1f2937';
  const dash = isGhost ? '5 3' : undefined;
  const swWidth = isSelected ? 3 : 2.2;

  return (
    <>
      <line x1={-len / 2} y1={0} x2={len / 2} y2={0} stroke="#ffffff" strokeWidth={8} />
      {opening.kind === 'window' && (
        <>
          <rect
            x={-len / 2}
            y={-3.5}
            width={len}
            height={7}
            fill="#e0f2fe"
            stroke={isSelected ? ISO_COLORS.blue : '#0284c7'}
            strokeWidth={isSelected ? 2.5 : 1.6}
            strokeDasharray={dash}
          />
          <line
            x1={-len / 2}
            y1={0}
            x2={len / 2}
            y2={0}
            stroke={isSelected ? ISO_COLORS.blue : '#0284c7'}
            strokeWidth={1}
          />
        </>
      )}
      {opening.kind === 'garage' && (
        <>
          <rect
            x={-len / 2}
            y={-6}
            width={len}
            height={12}
            fill={opening.isExit ? '#dcfce7' : '#e2e8f0'}
            stroke={stroke}
            strokeWidth={swWidth}
            strokeDasharray={dash}
          />
          {Array.from({ length: Math.max(2, Math.floor(len / 20) - 1) }, (_, idx) => {
            const slats = Math.max(3, Math.floor(len / 20));
            const sx = -len / 2 + (len / slats) * (idx + 1);
            return (
              <line
                key={idx}
                x1={sx}
                y1={-6}
                x2={sx}
                y2={6}
                stroke={stroke}
                strokeWidth={1.2}
                opacity={0.65}
              />
            );
          })}
        </>
      )}
      {opening.kind === 'sliding' && (
        <>
          <line
            x1={-len / 2}
            y1={-4}
            x2={len / 2}
            y2={-4}
            stroke={stroke}
            strokeWidth={1}
            opacity={0.5}
          />
          <line
            x1={-len / 2}
            y1={4}
            x2={len / 2}
            y2={4}
            stroke={stroke}
            strokeWidth={1}
            opacity={0.5}
          />
          <rect
            x={-len / 2}
            y={-3.5}
            width={len * 0.54}
            height={3.5}
            fill={opening.isExit ? ISO_COLORS.green : stroke}
            stroke={stroke}
            strokeWidth={1}
            strokeDasharray={dash}
          />
          <rect
            x={len / 2 - len * 0.54}
            y={0.5}
            width={len * 0.54}
            height={3.5}
            fill="#ffffff"
            stroke={stroke}
            strokeWidth={1.5}
            strokeDasharray={dash}
          />
        </>
      )}
      {opening.kind === 'revolving' &&
        (() => {
          const r = Math.min(24, len * 0.42);
          return (
            <>
              <circle
                cx={0}
                cy={0}
                r={r}
                fill="rgba(255,255,255,0.88)"
                stroke={stroke}
                strokeWidth={swWidth}
                strokeDasharray={dash}
              />
              <line x1={-r * 0.85} y1={0} x2={r * 0.85} y2={0} stroke={stroke} strokeWidth={1.8} />
              <line x1={0} y1={-r * 0.85} x2={0} y2={r * 0.85} stroke={stroke} strokeWidth={1.8} />
            </>
          );
        })()}
      {opening.kind === 'double' &&
        (() => {
          const half = len / 2;
          const rad = half * 0.9;
          const fill = opening.isExit ? 'rgba(0,122,69,0.14)' : 'rgba(255,255,255,0.85)';
          return (
            <>
              <path
                d={`M ${-half} 0 L ${-half} ${sw * rad} A ${rad} ${rad} 0 0 ${sw > 0 ? 0 : 1} 0 0`}
                fill={fill}
                stroke={stroke}
                strokeWidth={swWidth}
                strokeDasharray={dash}
              />
              <path
                d={`M ${half} 0 L ${half} ${sw * rad} A ${rad} ${rad} 0 0 ${sw > 0 ? 1 : 0} 0 0`}
                fill={fill}
                stroke={stroke}
                strokeWidth={swWidth}
                strokeDasharray={dash}
              />
              {opening.isExit && (
                <line
                  x1={-half}
                  y1={0}
                  x2={half}
                  y2={0}
                  stroke={ISO_COLORS.green}
                  strokeWidth={3.5}
                  strokeDasharray="4 3"
                />
              )}
            </>
          );
        })()}
      {(opening.kind === 'single' || opening.kind === 'fire_rated') &&
        (() => {
          const rad = len * 0.85;
          const fill = opening.isExit
            ? 'rgba(0,122,69,0.14)'
            : opening.kind === 'fire_rated'
              ? 'rgba(196,30,36,0.12)'
              : 'rgba(255,255,255,0.85)';
          return (
            <>
              <path
                d={`M ${-len / 2} 0 L ${-len / 2} ${sw * rad} A ${rad} ${rad} 0 0 ${sw > 0 ? 0 : 1} ${len / 2} 0`}
                fill={fill}
                stroke={stroke}
                strokeWidth={swWidth}
                strokeDasharray={dash}
              />
              {opening.kind === 'fire_rated' && (
                <line
                  x1={-len / 2}
                  y1={0}
                  x2={len / 2}
                  y2={0}
                  stroke={ISO_COLORS.red}
                  strokeWidth={2.4}
                />
              )}
              {opening.isExit && (
                <line
                  x1={-len / 2}
                  y1={0}
                  x2={len / 2}
                  y2={0}
                  stroke={ISO_COLORS.green}
                  strokeWidth={3.5}
                  strokeDasharray="4 3"
                />
              )}
            </>
          );
        })()}
    </>
  );
}

export function Canvas({
  plan,
  tool,
  selected,
  placeOrientation,
  placeFacing,
  trace,
  isTouchDevice = false,
  onSelect,
  onFocusPin,
  onSelectTool,
  onPushHistory,
  onUpdatePlan,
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
  const [isDragging, setIsDragging] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [hoverPoint, setHoverPoint] = useState<EvacuationPoint | null>(null);
  const [drawingRoute, setDrawingRoute] = useState<EvacuationPoint[] | null>(null);
  const [routeDrag, setRouteDrag] = useState<{
    startPt: EvacuationPoint;
    currentPt: EvacuationPoint;
    hasDragged: boolean;
  } | null>(null);
  const [wallDrag, setWallDrag] = useState<{
    startPt: EvacuationPoint;
    currentPt: EvacuationPoint;
  } | null>(null);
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
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
        setSpaceHeld(false);
      }
    };

    const onWindowBlur = () => {
      spaceHeldRef.current = false;
      setSpaceHeld(false);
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
    return {
      x: clamp(snapToGrid(raw.x), 20, CANVAS_WIDTH - 20),
      y: clamp(snapToGrid(raw.y), 20, CANVAS_HEIGHT - 20),
    };
  };

  const commitRoute = (points: EvacuationPoint[], toastMsg?: string) => {
    if (points.length >= 2) {
      const id = createElementId('rt');
      onUpdatePlan((draft) => {
        draft.routes.push({ id, kind: 'primary', points });
      }, true);
      onSelect({ type: 'route', id });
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
        setRouteDrag(null);
        setWallDrag(null);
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
              orientation: opening.orientation,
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
            orig: { x: box.x, y: box.y, w: box.w, h: box.h },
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
          onSelect({ type, id });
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
              dragRef.current = {
                kind: 'move',
                selType: type,
                id,
                offsetX: raw.x - item.x,
                offsetY: raw.y - item.y,
                origX: item.x,
                origY: item.y,
                origOrientation: 'orientation' in item ? item.orientation : undefined,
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

      onSelect(null);
      return;
    }

    if (tool.kind === 'route') {
      if (!activeDrawingRoute) {
        setRouteDrag({ startPt: pt, currentPt: pt, hasDragged: false });
        svgRef.current?.setPointerCapture?.(e.pointerId);
        return;
      }
      const prev = activeDrawingRoute[activeDrawingRoute.length - 1];
      if (!prev) return;
      const snap = findRouteSnapTarget(pt, plan);
      const next: EvacuationPoint = snap
        ? { x: snap.x, y: snap.y }
        : Math.abs(pt.x - prev.x) >= Math.abs(pt.y - prev.y)
          ? { x: pt.x, y: prev.y }
          : { x: prev.x, y: pt.y };

      if (next.x === prev.x && next.y === prev.y) {
        commitRoute(activeDrawingRoute, 'Traseu finalizat');
        return;
      }
      const segment = buildOrthogonalRoute(prev, next).slice(1);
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
      setWallDrag({ startPt: pt, currentPt: pt });
      svgRef.current?.setPointerCapture?.(e.pointerId);
      return;
    }

    if (tool.kind === 'room') {
      const style = ROOM_STYLES[tool.roomKind];
      const id = createElementId('r');
      const x = clamp(
        snapToGrid(pt.x - style.defaultW / 2),
        20,
        CANVAS_WIDTH - style.defaultW - 20
      );
      const y = clamp(
        snapToGrid(pt.y - style.defaultH / 2),
        20,
        CANVAS_HEIGHT - style.defaultH - 20
      );
      onUpdatePlan((draft) => {
        draft.rooms.push({
          id,
          x,
          y,
          w: style.defaultW,
          h: style.defaultH,
          label: style.labelRo,
          kind: tool.roomKind,
        });
      }, true);
      onSelect({ type: 'room', id });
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
      onSelect({ type: 'pillar', id });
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
      onSelect({ type: 'ramp', id });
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
      onSelect({ type: 'label', id });
      onSelectTool({ kind: 'select' });
      return;
    }

    if (tool.kind === 'opening') {
      const snapped = snapOpeningToNearestWall(pt, plan.rooms, plan.walls, placeOrientation);
      const style = OPENING_STYLES[tool.openingKind];
      const id = createElementId('d');
      onUpdatePlan((draft) => {
        draft.openings.push({
          id,
          x: snapped.x,
          y: snapped.y,
          orientation: snapped.orientation,
          width: style.defaultWidth,
          kind: tool.openingKind,
          isExit: Boolean(tool.isExit) && tool.openingKind !== 'window',
        });
      }, true);
      onSelect({ type: 'opening', id });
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
      onSelect({ type: 'pin', id });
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
      onSelect({ type: 'symbol', id });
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
      onSelect({ type: 'symbol', id });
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
      });
      setHoverPoint(pt);
      return;
    }

    if (activeWallDrag) {
      const ortho: EvacuationPoint =
        Math.abs(pt.x - activeWallDrag.startPt.x) >= Math.abs(pt.y - activeWallDrag.startPt.y)
          ? { x: pt.x, y: activeWallDrag.startPt.y }
          : { x: activeWallDrag.startPt.x, y: pt.y };
      setWallDrag({ startPt: activeWallDrag.startPt, currentPt: ortho });
      setHoverPoint(ortho);
      return;
    }

    if (!isSelect) {
      setHoverPoint((prev) => (prev && prev.x === pt.x && prev.y === pt.y ? prev : pt));
      return;
    }

    if (!drag) return;

    if (!drag.moved) {
      const pointerDelta = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
      if (pointerDelta < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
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

    if (drag.kind === 'resize_box') {
      const o = drag.orig;
      const right = o.x + o.w;
      const bottom = o.y + o.h;
      const min = drag.minSize;
      let nx = o.x;
      let ny = o.y;
      let nw = o.w;
      let nh = o.h;

      if (drag.corner === 'se') {
        nw = Math.max(min, clamp(pt.x, o.x + min, CANVAS_WIDTH - 20) - o.x);
        nh = Math.max(min, clamp(pt.y, o.y + min, CANVAS_HEIGHT - 20) - o.y);
      } else if (drag.corner === 'sw') {
        nx = clamp(pt.x, 20, right - min);
        nw = right - nx;
        nh = Math.max(min, clamp(pt.y, o.y + min, CANVAS_HEIGHT - 20) - o.y);
      } else if (drag.corner === 'ne') {
        ny = clamp(pt.y, 20, bottom - min);
        nh = bottom - ny;
        nw = Math.max(min, clamp(pt.x, o.x + min, CANVAS_WIDTH - 20) - o.x);
      } else {
        nx = clamp(pt.x, 20, right - min);
        ny = clamp(pt.y, 20, bottom - min);
        nw = right - nx;
        nh = bottom - ny;
      }

      const currentBox = (
        drag.boxType === 'room' ? plan.rooms : drag.boxType === 'pillar' ? plan.pillars : plan.ramps
      ).find((item) => item.id === drag.id);
      if (
        !currentBox ||
        (currentBox.x === nx && currentBox.y === ny && currentBox.w === nw && currentBox.h === nh)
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
      const next = computeWallEndpointResize(drag.orig, drag.end, pt);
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

    if (drag.kind === 'route_pt') {
      const currentPt = plan.routes.find((r) => r.id === drag.routeId)?.points[drag.idx];
      if (!currentPt || (currentPt.x === pt.x && currentPt.y === pt.y)) return;
      if (!drag.pushed) {
        onPushHistory();
        drag.pushed = true;
      }
      onUpdatePlan((draft) => {
        const rt = draft.routes.find((r) => r.id === drag.routeId);
        const point = rt?.points[drag.idx];
        if (point) {
          point.x = pt.x;
          point.y = pt.y;
        }
      });
      return;
    }

    if (drag.kind === 'move') {
      const raw = rawPtFromPointerEvent(e);
      let nx = clamp(snapToGrid(raw.x - drag.offsetX), 20, CANVAS_WIDTH - drag.w - 20);
      let ny = clamp(snapToGrid(raw.y - drag.offsetY), 20, CANVAS_HEIGHT - drag.h - 20);
      let nextOrientation: 'h' | 'v' | null = null;

      if (drag.selType === 'opening') {
        const existing = plan.openings.find((o) => o.id === drag.id);
        const snapped = snapOpeningToNearestWall(
          { x: nx, y: ny },
          plan.rooms,
          plan.walls,
          existing?.orientation ?? 'h'
        );
        nx = snapped.x;
        ny = snapped.y;
        nextOrientation = snapped.orientation;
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
                  ? plan.symbols.find((x) => x.id === drag.id)
                  : drag.selType === 'label'
                    ? plan.labels.find((x) => x.id === drag.id)
                    : plan.postingPoints.find((x) => x.id === drag.id);
      if (
        !currentItem ||
        (currentItem.x === nx &&
          currentItem.y === ny &&
          (!nextOrientation ||
            !('orientation' in currentItem) ||
            currentItem.orientation === nextOrientation))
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
            if (nextOrientation) item.orientation = nextOrientation;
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
        const pts = buildOrthogonalRoute(rd.startPt, end);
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
      onSelect({ type: 'wall', id });
      onSelectTool({ kind: 'select' });
      return;
    }

    if (dragRef.current) {
      dragRef.current = null;
      setIsDragging(false);
      setIsPanning(false);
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
      if (type && id) {
        onSelect({ type, id });
      }
    }
    onOpenContextMenu(e.clientX, e.clientY);
  };

  const handleDoubleClick = () => {
    if (tool.kind === 'route' && activeDrawingRoute) {
      commitRoute(activeDrawingRoute, 'Traseu finalizat');
    }
  };

  const hintText = (() => {
    if (tool.kind === 'select') {
      return 'Trage elemente sau capetele albastre pentru redimensionare. Click dreapta pe un element pentru Duplică, Copiază sau Șterge.';
    }
    if (tool.kind === 'route') {
      return 'Traseu verde: trage direct de la start la destinație (cot automat la 90°) — sau click pentru colțuri multiple (click dreapta finalizează).';
    }
    if (tool.kind === 'wall') {
      return 'Perete liber: trage pe schiță (orizontal sau vertical) sau fă click pentru un perete standard. Apasă Esc pentru anulare.';
    }
    if (tool.kind === 'opening') {
      return 'Plasează deschidere: apropie cursorul de un perete (se aliniază automat) sau apasă R pentru rotire, apoi click.';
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

  const selectedBox = (() => {
    if (!isSelect || !selected) return null;
    if (selected.type === 'room') {
      const r = plan.rooms.find((x) => x.id === selected.id);
      return r ? { boxType: 'room' as const, id: r.id, x: r.x, y: r.y, w: r.w, h: r.h } : null;
    }
    if (selected.type === 'pillar') {
      const p = plan.pillars.find((x) => x.id === selected.id);
      return p ? { boxType: 'pillar' as const, id: p.id, x: p.x, y: p.y, w: p.w, h: p.h } : null;
    }
    if (selected.type === 'ramp') {
      const r = plan.ramps.find((x) => x.id === selected.id);
      return r ? { boxType: 'ramp' as const, id: r.id, x: r.x, y: r.y, w: r.w, h: r.h } : null;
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

            {plan.rooms.map((r) => {
              const style = ROOM_STYLES[r.kind];
              const lx = r.x + r.w / 2;
              const ly =
                r.kind === 'hallway'
                  ? r.y + 22
                  : r.kind === 'spiral_stairs'
                    ? r.y + r.h - 14
                    : r.y + r.h / 2;
              return (
                <g
                  key={r.id}
                  data-el-type="room"
                  data-el-id={r.id}
                  pointerEvents={elPointerEvents}
                  style={{ cursor: dragCursor }}
                >
                  <rect
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={r.h}
                    fill={style.fill}
                    stroke={style.stroke}
                    strokeWidth={3}
                    strokeDasharray={
                      r.kind === 'exterior' || r.kind === 'terrace_refuge' ? '8 5' : undefined
                    }
                  />
                  {(r.kind === 'stairs' || r.kind === 'exterior_stairs') &&
                    (() => {
                      const steps = Math.max(4, Math.floor((r.h - 24) / 16));
                      return Array.from({ length: steps }, (_, i) => {
                        const sy = r.y + 12 + (i + 1) * ((r.h - 24) / (steps + 1));
                        return (
                          <line
                            key={i}
                            x1={r.x + 12}
                            y1={sy}
                            x2={r.x + r.w - 12}
                            y2={sy}
                            stroke={r.kind === 'exterior_stairs' ? '#16a34a' : '#94a3b8'}
                            strokeWidth={1.5}
                            pointerEvents="none"
                          />
                        );
                      });
                    })()}
                  {r.kind === 'spiral_stairs' &&
                    (() => {
                      const scx = r.x + r.w / 2;
                      const scy = r.y + r.h / 2;
                      const rad = Math.min(r.w, r.h) * 0.4;
                      return (
                        <g pointerEvents="none">
                          <circle
                            cx={scx}
                            cy={scy}
                            r={rad}
                            fill="#f8fafc"
                            stroke="#64748b"
                            strokeWidth={1.6}
                          />
                          {Array.from({ length: 12 }, (_, idx) => {
                            const a = (idx * 30 * Math.PI) / 180;
                            return (
                              <line
                                key={idx}
                                x1={scx + Math.cos(a) * 7}
                                y1={scy + Math.sin(a) * 7}
                                x2={scx + Math.cos(a) * rad}
                                y2={scy + Math.sin(a) * rad}
                                stroke="#94a3b8"
                                strokeWidth={1.3}
                              />
                            );
                          })}
                          <circle
                            cx={scx}
                            cy={scy}
                            r={7}
                            fill="#cbd5e1"
                            stroke="#475569"
                            strokeWidth={1.5}
                          />
                        </g>
                      );
                    })()}
                  {r.kind === 'lift' && (
                    <g pointerEvents="none">
                      <line
                        x1={r.x + 6}
                        y1={r.y + 6}
                        x2={r.x + r.w - 6}
                        y2={r.y + r.h - 6}
                        stroke="#fca5a5"
                        strokeWidth={1.5}
                      />
                      <line
                        x1={r.x + r.w - 6}
                        y1={r.y + 6}
                        x2={r.x + 6}
                        y2={r.y + r.h - 6}
                        stroke="#fca5a5"
                        strokeWidth={1.5}
                      />
                    </g>
                  )}
                  <text
                    x={lx}
                    y={ly}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={12.5}
                    fontWeight={600}
                    fill={r.kind === 'lift' ? '#991b1b' : '#334155'}
                    stroke={style.fill}
                    strokeWidth={4}
                    paintOrder="stroke"
                    pointerEvents="none"
                  >
                    {r.label}
                  </text>
                </g>
              );
            })}

            {plan.walls.map((w) => {
              const isSel = isSelect && selected?.type === 'wall' && selected.id === w.id;
              return (
                <g
                  key={w.id}
                  data-el-type="wall"
                  data-el-id={w.id}
                  pointerEvents={elPointerEvents}
                  style={{ cursor: dragCursor }}
                >
                  <line
                    x1={w.x1}
                    y1={w.y1}
                    x2={w.x2}
                    y2={w.y2}
                    stroke="transparent"
                    strokeWidth={16}
                  />
                  {isSel && (
                    <line
                      x1={w.x1}
                      y1={w.y1}
                      x2={w.x2}
                      y2={w.y2}
                      stroke="rgba(0,94,184,0.28)"
                      strokeWidth={11}
                      strokeLinecap="round"
                    />
                  )}
                  <line
                    x1={w.x1}
                    y1={w.y1}
                    x2={w.x2}
                    y2={w.y2}
                    stroke={isSel ? ISO_COLORS.blue : '#1f2937'}
                    strokeWidth={w.thickness ?? 4}
                    strokeLinecap="square"
                  />
                </g>
              );
            })}

            {plan.pillars.map((p) => (
              <g
                key={p.id}
                data-el-type="pillar"
                data-el-id={p.id}
                pointerEvents={elPointerEvents}
                style={{ cursor: dragCursor }}
              >
                <rect
                  x={p.x}
                  y={p.y}
                  width={p.w}
                  height={p.h}
                  fill="#334155"
                  stroke="#0f172a"
                  strokeWidth={1.5}
                />
              </g>
            ))}

            {plan.ramps.map((rm) => {
              const cx = rm.x + rm.w / 2;
              const cy = rm.y + rm.h / 2;
              return (
                <g
                  key={rm.id}
                  data-el-type="ramp"
                  data-el-id={rm.id}
                  pointerEvents={elPointerEvents}
                  style={{ cursor: dragCursor }}
                >
                  <rect
                    x={rm.x}
                    y={rm.y}
                    width={rm.w}
                    height={rm.h}
                    fill="#f1f5f9"
                    stroke="#475569"
                    strokeWidth={2}
                  />
                  <g
                    transform={`translate(${cx},${cy}) rotate(${rm.direction})`}
                    pointerEvents="none"
                  >
                    <line x1={0} y1={14} x2={0} y2={-10} stroke="#475569" strokeWidth={2.2} />
                    <polygon points="0,-16 -6,-6 6,-6" fill="#475569" />
                  </g>
                  {rm.label && (
                    <text
                      x={cx}
                      y={rm.y + rm.h - 9}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={600}
                      fill="#334155"
                      pointerEvents="none"
                    >
                      {rm.label}
                    </text>
                  )}
                </g>
              );
            })}

            {plan.openings.map((o) => {
              const isSel = isSelect && selected?.type === 'opening' && selected.id === o.id;
              const rot = o.orientation === 'v' ? 90 : 0;
              return (
                <g
                  key={o.id}
                  data-el-type="opening"
                  data-el-id={o.id}
                  transform={`translate(${o.x},${o.y}) rotate(${rot})`}
                  pointerEvents={elPointerEvents}
                  style={{ cursor: dragCursor }}
                >
                  <OpeningGeometrySvg opening={o} isSelected={isSel} />
                </g>
              );
            })}

            {plan.routes.map((rt) => {
              if (rt.points.length < 2) return null;
              const isSel = isSelect && selected?.type === 'route' && selected.id === rt.id;
              const ptsStr = rt.points.map((p) => `${p.x},${p.y}`).join(' ');
              return (
                <g
                  key={rt.id}
                  data-el-type="route"
                  data-el-id={rt.id}
                  pointerEvents={elPointerEvents}
                  style={{ cursor: isSelect ? 'pointer' : 'default' }}
                >
                  <polyline
                    points={ptsStr}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {isSel && (
                    <polyline
                      points={ptsStr}
                      fill="none"
                      stroke="rgba(0,94,184,0.28)"
                      strokeWidth={12}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  <polyline
                    points={ptsStr}
                    fill="none"
                    stroke={ISO_COLORS.green}
                    strokeWidth={rt.kind === 'primary' ? 4.5 : 3.2}
                    strokeDasharray={rt.kind === 'secondary' ? '9 6' : undefined}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    markerEnd="url(#evp-arrow-green)"
                  />
                  {rt.points.slice(0, -1).map((a, i) => {
                    const b = rt.points[i + 1];
                    if (!b) return null;
                    const dist = Math.hypot(b.x - a.x, b.y - a.y);
                    if (dist < 90) return null;
                    const mx = (a.x + b.x) / 2;
                    const my = (a.y + b.y) / 2;
                    const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
                    return (
                      <polygon
                        key={i}
                        points="6,0 -5,-4.5 -5,4.5"
                        fill={ISO_COLORS.green}
                        transform={`translate(${mx},${my}) rotate(${ang})`}
                        pointerEvents="none"
                      />
                    );
                  })}
                  {isSel && (
                    <>
                      {rt.points.slice(0, -1).map((a, i) => {
                        const b = rt.points[i + 1];
                        if (!b || Math.hypot(b.x - a.x, b.y - a.y) < 60) return null;
                        const mx = (a.x + b.x) / 2;
                        const my = (a.y + b.y) / 2;
                        return (
                          <g
                            key={`mid-${i}`}
                            data-route-mid={`${rt.id}:${i}`}
                            style={{ cursor: 'copy' }}
                          >
                            <circle
                              cx={mx}
                              cy={my}
                              r={7}
                              fill="#e6f4ec"
                              stroke={ISO_COLORS.green}
                              strokeWidth={1.5}
                            />
                            <path
                              d={`M ${mx - 3} ${my} h 6 M ${mx} ${my - 3} v 6`}
                              stroke={ISO_COLORS.green}
                              strokeWidth={1.6}
                              strokeLinecap="round"
                            />
                          </g>
                        );
                      })}
                      {rt.points.map((p, idx) => (
                        <circle
                          key={`pt-${idx}`}
                          data-route-pt={`${rt.id}:${idx}`}
                          cx={p.x}
                          cy={p.y}
                          r={6}
                          fill="#ffffff"
                          stroke={ISO_COLORS.blue}
                          strokeWidth={2.2}
                          style={{ cursor: 'grab' }}
                        />
                      ))}
                    </>
                  )}
                </g>
              );
            })}

            {plan.labels.map((lbl) => {
              const isSel = isSelect && selected?.type === 'label' && selected.id === lbl.id;
              const fontSize = lbl.size === 'lg' ? 15 : lbl.size === 'sm' ? 11 : 12.5;
              return (
                <g
                  key={lbl.id}
                  data-el-type="label"
                  data-el-id={lbl.id}
                  transform={`translate(${lbl.x},${lbl.y})`}
                  pointerEvents={elPointerEvents}
                  style={{ cursor: dragCursor }}
                >
                  {lbl.kind === 'north_arrow' ? (
                    <g transform={`rotate(${lbl.rotation ?? 0})`}>
                      {isSel && (
                        <circle
                          cx={0}
                          cy={0}
                          r={19}
                          fill="none"
                          stroke={ISO_COLORS.blue}
                          strokeWidth={2}
                          strokeDasharray="4 3"
                        />
                      )}
                      <circle
                        cx={0}
                        cy={0}
                        r={14}
                        fill="#ffffff"
                        stroke="#334155"
                        strokeWidth={1.6}
                      />
                      <polygon points="0,-11 -5,6 0,2 5,6" fill="#111827" />
                      <text
                        x={0}
                        y={-17}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={700}
                        fill="#111827"
                      >
                        N
                      </text>
                    </g>
                  ) : (
                    <>
                      {isSel && (
                        <rect
                          x={-Math.max(36, lbl.text.length * 4)}
                          y={-12}
                          width={Math.max(72, lbl.text.length * 8)}
                          height={24}
                          rx={4}
                          fill="rgba(0,94,184,0.08)"
                          stroke={ISO_COLORS.blue}
                          strokeWidth={1.6}
                        />
                      )}
                      <text
                        x={0}
                        y={4}
                        textAnchor="middle"
                        fontSize={fontSize}
                        fontWeight={600}
                        fill="#475569"
                      >
                        {lbl.text}
                      </text>
                    </>
                  )}
                </g>
              );
            })}

            {plan.symbols.map((sym) => {
              const isSel = isSelect && selected?.type === 'symbol' && selected.id === sym.id;
              const def = SYMBOL_BY_KIND[sym.kind];
              const label = sym.label?.trim() ?? '';
              const badgeW = Math.max(40, label.length * 6.2 + 10);
              return (
                <g
                  key={sym.id}
                  data-el-type="symbol"
                  data-el-id={sym.id}
                  transform={`translate(${sym.x},${sym.y})`}
                  pointerEvents={elPointerEvents}
                  style={{ cursor: dragCursor }}
                >
                  {isSel && (
                    <rect
                      x={-17}
                      y={-17}
                      width={34}
                      height={34}
                      rx={6}
                      fill="none"
                      stroke={ISO_COLORS.blue}
                      strokeWidth={2.5}
                    />
                  )}
                  <VectorPrimitivesGroup primitives={def.svgPrimitives} size={26} centered />
                  {label && (
                    <>
                      <rect
                        x={-badgeW / 2}
                        y={15}
                        width={badgeW}
                        height={14}
                        rx={3}
                        fill="rgba(255,255,255,0.92)"
                        stroke="#d1d5db"
                        strokeWidth={0.8}
                      />
                      <text
                        x={0}
                        y={24.5}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontWeight={700}
                        fill="#1f2937"
                        pointerEvents="none"
                      >
                        {label}
                      </text>
                    </>
                  )}
                </g>
              );
            })}

            {plan.postingPoints.map((pin) => {
              const isSel = isSelect && selected?.type === 'pin' && selected.id === pin.id;
              const shortBadge = pin.label.split('—')[0]?.trim() || pin.label;
              const bw = Math.max(76, shortBadge.length * 6.2 + 12);
              return (
                <g
                  key={pin.id}
                  data-el-type="pin"
                  data-el-id={pin.id}
                  transform={`translate(${pin.x},${pin.y})`}
                  pointerEvents={elPointerEvents}
                  style={{ cursor: dragCursor }}
                >
                  <path
                    d="M 0 0 L -11 -24 A 24 24 0 0 1 11 -24 Z"
                    fill="rgba(0,94,184,0.18)"
                    stroke={ISO_COLORS.blue}
                    strokeWidth={1}
                    strokeDasharray="3 2"
                    transform={`rotate(${pin.facing})`}
                  />
                  {isSel && (
                    <circle
                      cx={0}
                      cy={0}
                      r={18}
                      fill="none"
                      stroke={ISO_COLORS.blue}
                      strokeWidth={2}
                      strokeDasharray="4 3"
                    />
                  )}
                  <circle
                    cx={0}
                    cy={0}
                    r={12}
                    fill={ISO_COLORS.blue}
                    fillOpacity={0.2}
                    stroke={ISO_COLORS.blue}
                    strokeWidth={2.5}
                  />
                  <circle cx={0} cy={0} r={5} fill={ISO_COLORS.blue} />
                  <rect x={-bw / 2} y={14} width={bw} height={16} rx={3} fill={ISO_COLORS.blue} />
                  <text
                    x={0}
                    y={25}
                    textAnchor="middle"
                    fontSize={9}
                    fontWeight={700}
                    fill="#ffffff"
                    pointerEvents="none"
                  >
                    {shortBadge}
                  </text>
                </g>
              );
            })}

            {/* Top overlay layer so adjacent room borders never occlude selection handles. */}
            {selectedBox && (
              <g>
                <rect
                  x={selectedBox.x}
                  y={selectedBox.y}
                  width={selectedBox.w}
                  height={selectedBox.h}
                  fill="rgba(0,94,184,0.05)"
                  stroke={ISO_COLORS.blue}
                  strokeWidth={3.5}
                  pointerEvents="none"
                />
                {(
                  [
                    { key: 'nw', x: selectedBox.x, y: selectedBox.y, cur: 'nwse-resize' },
                    {
                      key: 'ne',
                      x: selectedBox.x + selectedBox.w,
                      y: selectedBox.y,
                      cur: 'nesw-resize',
                    },
                    {
                      key: 'sw',
                      x: selectedBox.x,
                      y: selectedBox.y + selectedBox.h,
                      cur: 'nesw-resize',
                    },
                    {
                      key: 'se',
                      x: selectedBox.x + selectedBox.w,
                      y: selectedBox.y + selectedBox.h,
                      cur: 'nwse-resize',
                    },
                  ] as const
                ).map((c) => (
                  <g
                    key={c.key}
                    data-resize-box={`${selectedBox.boxType}:${selectedBox.id}`}
                    data-corner={c.key}
                    style={{ cursor: c.cur }}
                  >
                    <rect x={c.x - 10} y={c.y - 10} width={20} height={20} fill="transparent" />
                    <rect
                      x={c.x - 5.5}
                      y={c.y - 5.5}
                      width={11}
                      height={11}
                      rx={2}
                      fill="#ffffff"
                      stroke={ISO_COLORS.blue}
                      strokeWidth={2.5}
                    />
                  </g>
                ))}
                {isDragging && (
                  <g pointerEvents="none">
                    <rect
                      x={selectedBox.x + selectedBox.w / 2 - 34}
                      y={selectedBox.y - 24}
                      width={68}
                      height={18}
                      rx={4}
                      fill={ISO_COLORS.blue}
                    />
                    <text
                      x={selectedBox.x + selectedBox.w / 2}
                      y={selectedBox.y - 12}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={700}
                      fill="#ffffff"
                    >
                      {selectedBox.w} × {selectedBox.h}
                    </text>
                  </g>
                )}
              </g>
            )}

            {selectedOpening &&
              (() => {
                const { start, end } = getOpeningEndpoints(selectedOpening);
                const resizeCursor =
                  selectedOpening.orientation === 'v' ? 'ns-resize' : 'ew-resize';
                return (
                  <g>
                    <line
                      x1={start.x}
                      y1={start.y}
                      x2={end.x}
                      y2={end.y}
                      stroke={ISO_COLORS.blue}
                      strokeWidth={1.8}
                      strokeDasharray="4 3"
                      pointerEvents="none"
                    />
                    {(
                      [
                        { key: 'start', pt: start },
                        { key: 'end', pt: end },
                      ] as const
                    ).map(({ key, pt }) => (
                      <g
                        key={key}
                        data-opening-end={`${selectedOpening.id}:${key}`}
                        style={{ cursor: resizeCursor }}
                      >
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={11 / Math.min(1, viewport.zoom)}
                          fill="transparent"
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={5.5}
                          fill="#ffffff"
                          stroke={ISO_COLORS.blue}
                          strokeWidth={2.4}
                        />
                      </g>
                    ))}
                    {isDragging && (
                      <g pointerEvents="none">
                        <rect
                          x={selectedOpening.x - 24}
                          y={selectedOpening.y - 28}
                          width={48}
                          height={18}
                          rx={4}
                          fill={ISO_COLORS.blue}
                        />
                        <text
                          x={selectedOpening.x}
                          y={selectedOpening.y - 16}
                          textAnchor="middle"
                          fontSize={10}
                          fontWeight={700}
                          fill="#ffffff"
                        >
                          {selectedOpening.width} px
                        </text>
                      </g>
                    )}
                  </g>
                );
              })()}

            {selectedWall && (
              <g>
                {(
                  [
                    { end: 1 as const, x: selectedWall.x1, y: selectedWall.y1 },
                    { end: 2 as const, x: selectedWall.x2, y: selectedWall.y2 },
                  ] as const
                ).map((pt) => (
                  <g
                    key={pt.end}
                    data-wall-end={`${selectedWall.id}:${pt.end}`}
                    style={{ cursor: 'grab' }}
                  >
                    <circle cx={pt.x} cy={pt.y} r={11} fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={6}
                      fill="#ffffff"
                      stroke={ISO_COLORS.blue}
                      strokeWidth={2.4}
                    />
                  </g>
                ))}
              </g>
            )}

            {!isSelect && (
              <g pointerEvents="none">
                {tool.kind === 'route' &&
                  activeRouteDrag?.hasDragged &&
                  (() => {
                    const snap = findRouteSnapTarget(activeRouteDrag.currentPt, plan);
                    const end = snap ? { x: snap.x, y: snap.y } : activeRouteDrag.currentPt;
                    const pts = buildOrthogonalRoute(activeRouteDrag.startPt, end);
                    return (
                      <>
                        <polyline
                          points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                          fill="none"
                          stroke={ISO_COLORS.green}
                          strokeWidth={4}
                          strokeDasharray="7 4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          markerEnd="url(#evp-arrow-green)"
                        />
                        <circle
                          cx={activeRouteDrag.startPt.x}
                          cy={activeRouteDrag.startPt.y}
                          r={5}
                          fill={ISO_COLORS.green}
                          stroke="#ffffff"
                          strokeWidth={1.5}
                        />
                        {snap ? (
                          <>
                            <circle
                              cx={snap.x}
                              cy={snap.y}
                              r={13}
                              fill="rgba(0,122,69,0.16)"
                              stroke={ISO_COLORS.green}
                              strokeWidth={2}
                            />
                            <rect
                              x={clamp(snap.x - 82, 8, CANVAS_WIDTH - 172)}
                              y={Math.max(8, snap.y - 34)}
                              width={164}
                              height={20}
                              rx={5}
                              fill={ISO_COLORS.green}
                            />
                            <text
                              x={clamp(snap.x, 90, CANVAS_WIDTH - 90)}
                              y={Math.max(21, snap.y - 21)}
                              textAnchor="middle"
                              fontSize={10}
                              fontWeight={700}
                              fill="#ffffff"
                            >
                              {snap.label}
                            </text>
                          </>
                        ) : (
                          <>
                            <rect
                              x={clamp(end.x - 56, 8, CANVAS_WIDTH - 120)}
                              y={Math.max(8, end.y - 30)}
                              width={112}
                              height={18}
                              rx={4}
                              fill="#18342e"
                              fillOpacity={0.9}
                            />
                            <text
                              x={clamp(end.x, 64, CANVAS_WIDTH - 64)}
                              y={Math.max(20, end.y - 18)}
                              textAnchor="middle"
                              fontSize={9.5}
                              fontWeight={600}
                              fill="#ffffff"
                            >
                              Eliberează = Gata
                            </text>
                          </>
                        )}
                      </>
                    );
                  })()}

                {tool.kind === 'route' &&
                  !activeRouteDrag?.hasDragged &&
                  activeDrawingRoute &&
                  hoverPoint &&
                  (() => {
                    const prev = activeDrawingRoute[activeDrawingRoute.length - 1];
                    if (!prev) return null;
                    const snap = findRouteSnapTarget(hoverPoint, plan);
                    const next = snap
                      ? { x: snap.x, y: snap.y }
                      : Math.abs(hoverPoint.x - prev.x) >= Math.abs(hoverPoint.y - prev.y)
                        ? { x: hoverPoint.x, y: prev.y }
                        : { x: prev.x, y: hoverPoint.y };
                    const same = next.x === prev.x && next.y === prev.y;
                    const livePts = same
                      ? activeDrawingRoute
                      : [...activeDrawingRoute, ...buildOrthogonalRoute(prev, next).slice(1)];
                    const pillText = same
                      ? 'Click din nou = Finalizează'
                      : snap
                        ? `Click = ${snap.label}`
                        : 'Click = colț · Click dreapta = Gata';
                    const pillW = Math.max(140, pillText.length * 5.7 + 16);
                    return (
                      <>
                        <polyline
                          points={livePts.map((p) => `${p.x},${p.y}`).join(' ')}
                          fill="none"
                          stroke={ISO_COLORS.green}
                          strokeWidth={3.5}
                          strokeDasharray="6 4"
                          markerEnd="url(#evp-arrow-green)"
                        />
                        {activeDrawingRoute.map((p, idx) => (
                          <circle
                            key={idx}
                            cx={p.x}
                            cy={p.y}
                            r={4.5}
                            fill={ISO_COLORS.green}
                            stroke="#ffffff"
                            strokeWidth={1.5}
                          />
                        ))}
                        {snap ? (
                          <circle
                            cx={snap.x}
                            cy={snap.y}
                            r={13}
                            fill="rgba(0,122,69,0.18)"
                            stroke={ISO_COLORS.green}
                            strokeWidth={2}
                          />
                        ) : (
                          <circle
                            cx={next.x}
                            cy={next.y}
                            r={5.5}
                            fill={ISO_COLORS.green}
                            fillOpacity={0.35}
                            stroke={ISO_COLORS.green}
                            strokeWidth={1.5}
                          />
                        )}
                        <rect
                          x={clamp(next.x - pillW / 2, 8, CANVAS_WIDTH - pillW - 8)}
                          y={Math.max(8, next.y - 34)}
                          width={pillW}
                          height={20}
                          rx={5}
                          fill={snap || same ? ISO_COLORS.green : '#18342e'}
                        />
                        <text
                          x={clamp(next.x, pillW / 2 + 8, CANVAS_WIDTH - pillW / 2 - 8)}
                          y={Math.max(21, next.y - 21)}
                          textAnchor="middle"
                          fontSize={9.5}
                          fontWeight={600}
                          fill="#ffffff"
                        >
                          {pillText}
                        </text>
                      </>
                    );
                  })()}

                {tool.kind === 'route' &&
                  !activeRouteDrag?.hasDragged &&
                  !activeDrawingRoute &&
                  hoverPoint && (
                    <>
                      <circle
                        cx={hoverPoint.x}
                        cy={hoverPoint.y}
                        r={7}
                        fill={ISO_COLORS.green}
                        fillOpacity={0.2}
                        stroke={ISO_COLORS.green}
                        strokeWidth={2}
                        strokeDasharray="3 2"
                      />
                      <circle cx={hoverPoint.x} cy={hoverPoint.y} r={3} fill={ISO_COLORS.green} />
                    </>
                  )}

                {tool.kind === 'wall' && activeWallDrag && (
                  <line
                    x1={activeWallDrag.startPt.x}
                    y1={activeWallDrag.startPt.y}
                    x2={activeWallDrag.currentPt.x}
                    y2={activeWallDrag.currentPt.y}
                    stroke={ISO_COLORS.blue}
                    strokeWidth={4}
                    strokeDasharray="6 4"
                  />
                )}

                {tool.kind === 'wall' && !activeWallDrag && hoverPoint && (
                  <line
                    x1={hoverPoint.x}
                    y1={hoverPoint.y}
                    x2={clamp(hoverPoint.x + 120, 20, CANVAS_WIDTH - 20)}
                    y2={hoverPoint.y}
                    stroke={ISO_COLORS.blue}
                    strokeWidth={4}
                    strokeDasharray="6 4"
                    opacity={0.7}
                  />
                )}

                {tool.kind === 'room' &&
                  hoverPoint &&
                  (() => {
                    const st = ROOM_STYLES[tool.roomKind];
                    const x = clamp(
                      snapToGrid(hoverPoint.x - st.defaultW / 2),
                      20,
                      CANVAS_WIDTH - st.defaultW - 20
                    );
                    const y = clamp(
                      snapToGrid(hoverPoint.y - st.defaultH / 2),
                      20,
                      CANVAS_HEIGHT - st.defaultH - 20
                    );
                    return (
                      <g opacity={0.72}>
                        <rect
                          x={x}
                          y={y}
                          width={st.defaultW}
                          height={st.defaultH}
                          fill={st.fill}
                          fillOpacity={0.65}
                          stroke={ISO_COLORS.blue}
                          strokeWidth={2.5}
                          strokeDasharray="7 4"
                        />
                        <text
                          x={x + st.defaultW / 2}
                          y={y + st.defaultH / 2 - 6}
                          textAnchor="middle"
                          fontSize={12.5}
                          fontWeight={600}
                          fill={ISO_COLORS.blue}
                        >
                          {st.labelRo}
                        </text>
                        <text
                          x={x + st.defaultW / 2}
                          y={y + st.defaultH / 2 + 12}
                          textAnchor="middle"
                          fontSize={10.5}
                          fill={ISO_COLORS.blue}
                        >
                          {st.defaultW} × {st.defaultH}
                        </text>
                      </g>
                    );
                  })()}

                {tool.kind === 'pillar' && hoverPoint && (
                  <rect
                    x={clamp(snapToGrid(hoverPoint.x - 10), 20, CANVAS_WIDTH - 40)}
                    y={clamp(snapToGrid(hoverPoint.y - 10), 20, CANVAS_HEIGHT - 40)}
                    width={20}
                    height={20}
                    fill="#334155"
                    fillOpacity={0.6}
                    stroke={ISO_COLORS.blue}
                    strokeWidth={2}
                    strokeDasharray="4 2"
                  />
                )}

                {tool.kind === 'ramp' && hoverPoint && (
                  <rect
                    x={clamp(snapToGrid(hoverPoint.x - 50), 20, CANVAS_WIDTH - 120)}
                    y={clamp(snapToGrid(hoverPoint.y - 30), 20, CANVAS_HEIGHT - 80)}
                    width={100}
                    height={60}
                    fill="#f1f5f9"
                    fillOpacity={0.7}
                    stroke={ISO_COLORS.blue}
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />
                )}

                {tool.kind === 'opening' &&
                  hoverPoint &&
                  (() => {
                    const snapped = snapOpeningToNearestWall(
                      hoverPoint,
                      plan.rooms,
                      plan.walls,
                      placeOrientation
                    );
                    const style = OPENING_STYLES[tool.openingKind];
                    const rot = snapped.orientation === 'v' ? 90 : 0;
                    return (
                      <g
                        transform={`translate(${snapped.x},${snapped.y}) rotate(${rot})`}
                        opacity={0.82}
                      >
                        <OpeningGeometrySvg
                          opening={{
                            kind: tool.openingKind,
                            width: style.defaultWidth,
                            isExit: Boolean(tool.isExit) && tool.openingKind !== 'window',
                          }}
                          isGhost
                        />
                        <circle
                          cx={0}
                          cy={0}
                          r={3.5}
                          fill={tool.isExit ? ISO_COLORS.green : ISO_COLORS.blue}
                        />
                      </g>
                    );
                  })()}

                {tool.kind === 'pin' && hoverPoint && (
                  <g transform={`translate(${hoverPoint.x},${hoverPoint.y})`} opacity={0.75}>
                    <path
                      d="M 0 0 L -11 -24 A 24 24 0 0 1 11 -24 Z"
                      fill="rgba(0,94,184,0.22)"
                      stroke={ISO_COLORS.blue}
                      strokeWidth={1.2}
                      strokeDasharray="3 2"
                      transform={`rotate(${placeFacing})`}
                    />
                    <circle
                      cx={0}
                      cy={0}
                      r={12}
                      fill={ISO_COLORS.blue}
                      fillOpacity={0.2}
                      stroke={ISO_COLORS.blue}
                      strokeWidth={2}
                      strokeDasharray="4 3"
                    />
                    <circle cx={0} cy={0} r={4.5} fill={ISO_COLORS.blue} />
                  </g>
                )}

                {(tool.kind === 'symbol' || tool.kind === 'inventory_symbol') &&
                  hoverPoint &&
                  (() => {
                    const kind =
                      tool.kind === 'inventory_symbol'
                        ? syncedItemToSymbolKind(tool.item)
                        : tool.symbolKind;
                    const def = SYMBOL_BY_KIND[kind];
                    return (
                      <g transform={`translate(${hoverPoint.x},${hoverPoint.y})`} opacity={0.76}>
                        <rect
                          x={-17}
                          y={-17}
                          width={34}
                          height={34}
                          rx={6}
                          fill="rgba(0,94,184,0.08)"
                          stroke={ISO_COLORS.blue}
                          strokeWidth={2}
                          strokeDasharray="4 3"
                        />
                        <VectorPrimitivesGroup primitives={def.svgPrimitives} size={26} centered />
                      </g>
                    );
                  })()}

                {tool.kind === 'label' && hoverPoint && (
                  <g transform={`translate(${hoverPoint.x},${hoverPoint.y})`} opacity={0.75}>
                    {tool.labelKind === 'north_arrow' ? (
                      <g transform={`rotate(${placeFacing})`}>
                        <circle
                          cx={0}
                          cy={0}
                          r={14}
                          fill="#ffffff"
                          stroke={ISO_COLORS.blue}
                          strokeWidth={1.6}
                        />
                        <polygon points="0,-11 -5,6 0,2 5,6" fill={ISO_COLORS.blue} />
                      </g>
                    ) : (
                      <text
                        x={0}
                        y={4}
                        textAnchor="middle"
                        fontSize={12.5}
                        fontWeight={600}
                        fill={ISO_COLORS.blue}
                      >
                        Stradă / Zonă
                      </text>
                    )}
                  </g>
                )}
              </g>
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
