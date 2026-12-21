import { memo } from 'react';

import { syncedItemToSymbolKind } from '../checks';
import {
  buildNorthArrowElements,
  buildOpeningElements,
  buildPillarElements,
  buildRampElements,
  buildRoomShapeElements,
  getRoomLabelAnchor,
} from '../floor-plan';
import {
  buildOrthogonalRoute,
  clamp,
  findRouteSnapTarget,
  getOpeningEndpoints,
  getWallMetrics,
  isPolygonRoom,
  mapSymbolSize,
  normalizeWallAngleDeg,
  rotatePointAround,
  roundCoord,
  snapOpeningToNearestWall,
  snapToGrid,
} from '../geometry';
import { PosterElementsSvg } from '../PosterPreviewSvg';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type EvacuationDirection,
  type EvacuationLabel,
  type EvacuationOpening,
  type EvacuationPlanScene,
  type EvacuationPoint,
  type EvacuationPostingPoint,
  type EvacuationRoom,
  type EvacuationWall,
} from '../schema';
import { ISO_COLORS, OPENING_STYLES, ROOM_STYLES, SYMBOL_BY_KIND } from '../symbols';
import { computeSelectionBounds, isSelectedItem, type MarqueeRect } from './selection';
import { VectorPrimitivesGroup } from './SymbolSvg';
import type { EditorTool, SelectionRef } from './types';

export interface SelectedBoxState {
  boxType: 'room' | 'pillar' | 'ramp';
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  round?: boolean;
}

export interface CanvasSceneElementsProps {
  plan: EvacuationPlanScene;
  isSelect: boolean;
  selectedItems: readonly SelectionRef[];
  elPointerEvents: 'auto' | 'none';
  dragCursor: string;
}

const RoomSceneElement = memo(function RoomSceneElement({
  room,
  elPointerEvents,
  dragCursor,
}: {
  room: EvacuationRoom;
  elPointerEvents: 'auto' | 'none';
  dragCursor: string;
}) {
  const style = ROOM_STYLES[room.kind];
  const anchor = getRoomLabelAnchor(room);
  return (
    <g
      data-el-type="room"
      data-el-id={room.id}
      pointerEvents={elPointerEvents}
      style={{ cursor: dragCursor }}
    >
      <PosterElementsSvg elements={buildRoomShapeElements(room)} prefix={`room-${room.id}`} />
      <text
        x={anchor.x}
        y={anchor.y}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={12.5}
        fontWeight={600}
        fill={room.kind === 'lift' ? '#991b1b' : '#334155'}
        stroke={style.fill}
        strokeWidth={4}
        paintOrder="stroke"
        pointerEvents="none"
      >
        {room.label}
      </text>
    </g>
  );
});

export function CanvasSceneElements({
  plan,
  isSelect,
  selectedItems,
  elPointerEvents,
  dragCursor,
}: CanvasSceneElementsProps) {
  const isSingleSelected = selectedItems.length === 1;
  return (
    <>
      {plan.rooms.map((r) => (
        <RoomSceneElement
          key={r.id}
          room={r}
          elPointerEvents={elPointerEvents}
          dragCursor={dragCursor}
        />
      ))}

      {plan.walls.map((w) => {
        const isSel = isSelect && isSelectedItem(selectedItems, 'wall', w.id);
        return (
          <g
            key={w.id}
            data-el-type="wall"
            data-el-id={w.id}
            pointerEvents={elPointerEvents}
            style={{ cursor: dragCursor }}
          >
            <line x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke="transparent" strokeWidth={16} />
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
          <PosterElementsSvg elements={buildPillarElements(p)} prefix={`pillar-${p.id}`} />
        </g>
      ))}

      {plan.ramps.map((rm) => {
        const isVerticalRamp = rm.direction === 0 || rm.direction === 180;
        const labelBase = {
          x: rm.x + rm.w / 2,
          y: isVerticalRamp ? rm.y + rm.h / 2 + 3 : rm.y + rm.h - 9,
        };
        const labelPos = rm.rotation
          ? rotatePointAround(labelBase, { x: rm.x + rm.w / 2, y: rm.y + rm.h / 2 }, rm.rotation)
          : labelBase;
        return (
          <g
            key={rm.id}
            data-el-type="ramp"
            data-el-id={rm.id}
            pointerEvents={elPointerEvents}
            style={{ cursor: dragCursor }}
          >
            <PosterElementsSvg elements={buildRampElements(rm)} prefix={`ramp-${rm.id}`} />
            {rm.label && (
              <text
                x={roundCoord(labelPos.x)}
                y={roundCoord(labelPos.y)}
                textAnchor="middle"
                fontSize={10}
                fontWeight={600}
                fill="#334155"
                stroke="#f1f5f9"
                strokeWidth={3.5}
                paintOrder="stroke"
                pointerEvents="none"
              >
                {rm.label}
              </text>
            )}
          </g>
        );
      })}

      {plan.openings.map((o) => {
        const isSel = isSelect && isSelectedItem(selectedItems, 'opening', o.id);
        return (
          <g
            key={o.id}
            data-el-type="opening"
            data-el-id={o.id}
            transform={`translate(${o.x},${o.y}) rotate(${o.angle})`}
            pointerEvents={elPointerEvents}
            style={{ cursor: dragCursor }}
          >
            <PosterElementsSvg
              elements={buildOpeningElements(o, { isSelected: isSel, counterRotateDeg: -o.angle })}
              prefix={`opening-${o.id}`}
            />
          </g>
        );
      })}

      <g pointerEvents="none">
        {plan.routes.map((rt) => {
          if (rt.points.length < 2) return null;
          const ptsStr = rt.points.map((p) => `${p.x},${p.y}`).join(' ');
          return (
            <polyline
              key={`route-halo-${rt.id}`}
              points={ptsStr}
              fill="none"
              stroke="#ffffff"
              strokeWidth={rt.kind === 'primary' ? 7.5 : 5.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
      </g>

      {plan.routes.map((rt) => {
        if (rt.points.length < 2) return null;
        const isSel = isSelect && isSelectedItem(selectedItems, 'route', rt.id);
        const showRouteHandles = isSel && isSingleSelected;
        const ptsStr = rt.points.map((p) => `${p.x},${p.y}`).join(' ');
        return (
          <g
            key={rt.id}
            data-el-type="route"
            data-el-id={rt.id}
            pointerEvents={elPointerEvents}
            style={{
              cursor: isSel && !isSingleSelected ? dragCursor : isSelect ? 'pointer' : 'default',
            }}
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
            {showRouteHandles && (
              <>
                {rt.points.slice(0, -1).map((a, i) => {
                  const b = rt.points[i + 1];
                  if (!b || Math.hypot(b.x - a.x, b.y - a.y) < 60) return null;
                  const mx = (a.x + b.x) / 2;
                  const my = (a.y + b.y) / 2;
                  return (
                    <g key={`mid-${i}`} data-route-mid={`${rt.id}:${i}`} style={{ cursor: 'copy' }}>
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
        const isSel = isSelect && isSelectedItem(selectedItems, 'label', lbl.id);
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
                <PosterElementsSvg
                  elements={buildNorthArrowElements()}
                  prefix={`north-${lbl.id}`}
                />
              </g>
            ) : (
              <g transform={lbl.rotation ? `rotate(${lbl.rotation})` : undefined}>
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
              </g>
            )}
          </g>
        );
      })}

      {plan.symbols.map((sym) => {
        const isSel = isSelect && isSelectedItem(selectedItems, 'symbol', sym.id);
        const def = SYMBOL_BY_KIND[sym.kind];
        const size = mapSymbolSize(def.kind);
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
                x={-size / 2 - 4}
                y={-17}
                width={size + 8}
                height={34}
                rx={6}
                fill="none"
                stroke={ISO_COLORS.blue}
                strokeWidth={2.5}
              />
            )}
            <VectorPrimitivesGroup primitives={def.svgPrimitives} size={size} centered />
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
        const isSel = isSelect && isSelectedItem(selectedItems, 'pin', pin.id);
        const shortBadge = pin.label.match(/^Afiș \d+(?= · )/)?.[0] ?? pin.label;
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
                r={19}
                fill="none"
                stroke={ISO_COLORS.blue}
                strokeWidth={2}
                strokeDasharray="4 3"
              />
            )}
            <circle cx={0} cy={0} r={13.5} fill="#ffffff" />
            <circle cx={0} cy={0} r={11} fill={ISO_COLORS.blue} />
            <circle cx={0} cy={0} r={4} fill="#ffffff" />
            <rect
              x={-bw / 2}
              y={16}
              width={bw}
              height={16}
              rx={3}
              fill={ISO_COLORS.blue}
              stroke="#ffffff"
              strokeWidth={1.6}
            />
            <text
              x={0}
              y={27}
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
    </>
  );
}

export interface CanvasSelectionOverlayProps {
  plan: EvacuationPlanScene;
  selectedItems: readonly SelectionRef[];
  selectedBox: SelectedBoxState | null;
  selectedPolygonRoom: EvacuationRoom | null;
  selectedOpening: EvacuationOpening | null;
  selectedWall: EvacuationWall | null;
  selectedLabel: EvacuationLabel | null;
  selectedPin: EvacuationPostingPoint | null;
  polygonRotateDeg?: number | null;
  marqueeRect: MarqueeRect | null;
  isDragging: boolean;
  isRotating?: boolean;
  zoom: number;
}

function RotationLollipop({
  x,
  stemY,
  handleY,
  zoom,
  rotateBoxAttr,
  rotateElAttr,
}: {
  x: number;
  stemY: number;
  handleY: number;
  zoom: number;
  rotateBoxAttr?: string;
  rotateElAttr?: string;
}) {
  return (
    <>
      <line
        x1={x}
        y1={stemY}
        x2={x}
        y2={handleY}
        stroke={ISO_COLORS.blue}
        strokeWidth={1.8}
        pointerEvents="none"
      />
      <g data-rotate-box={rotateBoxAttr} data-rotate-el={rotateElAttr} style={{ cursor: 'grab' }}>
        <circle cx={x} cy={handleY} r={12 / Math.min(1, zoom)} fill="transparent" />
        <circle
          cx={x}
          cy={handleY}
          r={6}
          fill="#ffffff"
          stroke={ISO_COLORS.blue}
          strokeWidth={2.2}
        />
        <circle cx={x} cy={handleY} r={2} fill={ISO_COLORS.blue} />
      </g>
    </>
  );
}

export function CanvasSelectionOverlay({
  plan,
  selectedItems,
  selectedBox,
  selectedPolygonRoom,
  selectedOpening,
  selectedWall,
  selectedLabel,
  selectedPin,
  polygonRotateDeg = null,
  marqueeRect,
  isDragging,
  isRotating = false,
  zoom,
}: CanvasSelectionOverlayProps) {
  const isMulti = selectedItems.length > 1;
  const multiBounds = isMulti ? computeSelectionBounds(plan, selectedItems) : null;

  return (
    <>
      {isMulti && (
        <g pointerEvents="none">
          {selectedItems.map((sel) => {
            if (sel.type === 'room') {
              const r = plan.rooms.find((x) => x.id === sel.id);
              if (!r) return null;
              if (isPolygonRoom(r) && r.points) {
                return (
                  <polygon
                    key={`ms-room-${r.id}`}
                    points={r.points.map((p) => `${p.x},${p.y}`).join(' ')}
                    fill="rgba(0,94,184,0.06)"
                    stroke={ISO_COLORS.blue}
                    strokeWidth={2.5}
                  />
                );
              }
              const cx = r.x + r.w / 2;
              const cy = r.y + r.h / 2;
              return (
                <rect
                  key={`ms-room-${r.id}`}
                  x={r.x}
                  y={r.y}
                  width={r.w}
                  height={r.h}
                  transform={r.rotation ? `rotate(${r.rotation} ${cx} ${cy})` : undefined}
                  fill="rgba(0,94,184,0.06)"
                  stroke={ISO_COLORS.blue}
                  strokeWidth={2.5}
                />
              );
            }
            if (sel.type === 'pillar' || sel.type === 'ramp') {
              const box =
                sel.type === 'pillar'
                  ? plan.pillars.find((x) => x.id === sel.id)
                  : plan.ramps.find((x) => x.id === sel.id);
              if (!box) return null;
              const cx = box.x + box.w / 2;
              const cy = box.y + box.h / 2;
              if (sel.type === 'pillar' && 'shape' in box && box.shape === 'round') {
                return (
                  <circle
                    key={`ms-pillar-${box.id}`}
                    cx={cx}
                    cy={cy}
                    r={Math.min(box.w, box.h) / 2 + 2}
                    fill="rgba(0,94,184,0.08)"
                    stroke={ISO_COLORS.blue}
                    strokeWidth={2.5}
                  />
                );
              }
              return (
                <rect
                  key={`ms-${sel.type}-${box.id}`}
                  x={box.x}
                  y={box.y}
                  width={box.w}
                  height={box.h}
                  transform={box.rotation ? `rotate(${box.rotation} ${cx} ${cy})` : undefined}
                  fill="rgba(0,94,184,0.08)"
                  stroke={ISO_COLORS.blue}
                  strokeWidth={2.5}
                />
              );
            }
            return null;
          })}
          {multiBounds && (
            <>
              <rect
                data-testid="evacuation-multi-select-bounds"
                x={multiBounds.x - 4}
                y={multiBounds.y - 4}
                width={multiBounds.w + 8}
                height={multiBounds.h + 8}
                rx={4}
                fill="rgba(0,94,184,0.03)"
                stroke={ISO_COLORS.blue}
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
              {isDragging && (
                <g>
                  <rect
                    x={clamp(multiBounds.x + multiBounds.w / 2 - 44, 8, CANVAS_WIDTH - 96)}
                    y={Math.max(8, multiBounds.y - 26)}
                    width={88}
                    height={18}
                    rx={4}
                    fill={ISO_COLORS.blue}
                  />
                  <text
                    x={clamp(multiBounds.x + multiBounds.w / 2, 52, CANVAS_WIDTH - 52)}
                    y={Math.max(20, multiBounds.y - 14)}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={700}
                    fill="#ffffff"
                  >
                    {selectedItems.length} selectate
                  </text>
                </g>
              )}
            </>
          )}
        </g>
      )}

      {marqueeRect && marqueeRect.w > 0 && marqueeRect.h > 0 && (
        <rect
          data-testid="evacuation-marquee-rect"
          x={marqueeRect.x}
          y={marqueeRect.y}
          width={marqueeRect.w}
          height={marqueeRect.h}
          rx={2}
          fill="rgba(0,94,184,0.10)"
          stroke={ISO_COLORS.blue}
          strokeWidth={1.5}
          strokeDasharray="5 3"
          pointerEvents="none"
        />
      )}
      {selectedPolygonRoom &&
        selectedPolygonRoom.points &&
        selectedPolygonRoom.points.length >= 3 &&
        (() => {
          const pts = selectedPolygonRoom.points;
          const hitRadius = 11 / Math.min(1, zoom);
          const cx = roundCoord(selectedPolygonRoom.x + selectedPolygonRoom.w / 2);
          const stemY = selectedPolygonRoom.y;
          const handleY = stemY - 24;
          return (
            <g>
              <polygon
                points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="rgba(0,94,184,0.06)"
                stroke={ISO_COLORS.blue}
                strokeWidth={3.5}
                pointerEvents="none"
              />
              <RotationLollipop
                x={cx}
                stemY={stemY}
                handleY={handleY}
                zoom={zoom}
                rotateElAttr={`polygon_room:${selectedPolygonRoom.id}`}
              />
              {pts.map((a, i) => {
                const b = pts[(i + 1) % pts.length];
                if (!b || Math.hypot(b.x - a.x, b.y - a.y) < 44) return null;
                const mx = roundCoord((a.x + b.x) / 2);
                const my = roundCoord((a.y + b.y) / 2);
                return (
                  <g
                    key={`room-mid-${i}`}
                    data-room-mid={`${selectedPolygonRoom.id}:${i}`}
                    style={{ cursor: 'copy' }}
                  >
                    <circle cx={mx} cy={my} r={hitRadius} fill="transparent" />
                    <circle
                      cx={mx}
                      cy={my}
                      r={7}
                      fill="#e0f2fe"
                      stroke={ISO_COLORS.blue}
                      strokeWidth={1.5}
                    />
                    <path
                      d={`M ${mx - 3} ${my} h 6 M ${mx} ${my - 3} v 6`}
                      stroke={ISO_COLORS.blue}
                      strokeWidth={1.6}
                      strokeLinecap="round"
                      pointerEvents="none"
                    />
                  </g>
                );
              })}
              {pts.map((p, idx) => (
                <g
                  key={`room-pt-${idx}`}
                  data-room-pt={`${selectedPolygonRoom.id}:${idx}`}
                  style={{ cursor: 'grab' }}
                >
                  <circle cx={p.x} cy={p.y} r={hitRadius} fill="transparent" />
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={6}
                    fill="#ffffff"
                    stroke={ISO_COLORS.blue}
                    strokeWidth={2.4}
                  />
                </g>
              ))}
              {isRotating && polygonRotateDeg != null && (
                <g pointerEvents="none">
                  <rect
                    x={clamp(cx - 28, 8, CANVAS_WIDTH - 64)}
                    y={Math.max(8, handleY - 26)}
                    width={56}
                    height={18}
                    rx={4}
                    fill={ISO_COLORS.blue}
                  />
                  <text
                    x={clamp(cx, 36, CANVAS_WIDTH - 36)}
                    y={Math.max(20, handleY - 14)}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={700}
                    fill="#ffffff"
                  >
                    {(() => {
                      const deg = Math.round(polygonRotateDeg);
                      const signed = deg > 180 ? deg - 360 : deg;
                      return `${signed > 0 ? '+' : ''}${signed}°`;
                    })()}
                  </text>
                </g>
              )}
            </g>
          );
        })()}

      {selectedBox &&
        (() => {
          const cx = selectedBox.x + selectedBox.w / 2;
          const cy = selectedBox.y + selectedBox.h / 2;
          const rotTransform = selectedBox.rotation
            ? `rotate(${selectedBox.rotation} ${cx} ${cy})`
            : undefined;
          const rotateHandleY = selectedBox.y - 22;
          return (
            <g>
              <g transform={rotTransform}>
                {selectedBox.round ? (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={Math.min(selectedBox.w, selectedBox.h) / 2 + 2}
                    fill="rgba(0,94,184,0.05)"
                    stroke={ISO_COLORS.blue}
                    strokeWidth={3}
                    pointerEvents="none"
                  />
                ) : (
                  <>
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
                    <RotationLollipop
                      x={cx}
                      stemY={selectedBox.y}
                      handleY={rotateHandleY}
                      zoom={zoom}
                      rotateBoxAttr={`${selectedBox.boxType}:${selectedBox.id}`}
                    />
                  </>
                )}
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
              </g>
              {isDragging && (
                <g pointerEvents="none">
                  <rect
                    x={clamp(cx - 38, 8, CANVAS_WIDTH - 84)}
                    y={Math.max(8, selectedBox.y - 46)}
                    width={76}
                    height={18}
                    rx={4}
                    fill={ISO_COLORS.blue}
                  />
                  <text
                    x={clamp(cx, 46, CANVAS_WIDTH - 46)}
                    y={Math.max(20, selectedBox.y - 34)}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={700}
                    fill="#ffffff"
                  >
                    {isRotating
                      ? `${Math.round(selectedBox.rotation)}°`
                      : `${selectedBox.w} × ${selectedBox.h}`}
                  </text>
                </g>
              )}
            </g>
          );
        })()}

      {selectedOpening &&
        (() => {
          const { start, end } = getOpeningEndpoints(selectedOpening);
          const normAngle = normalizeWallAngleDeg(selectedOpening.angle);
          const resizeCursor =
            normAngle >= 67.5 && normAngle < 112.5
              ? 'ns-resize'
              : normAngle >= 22.5 && normAngle < 67.5
                ? 'nwse-resize'
                : normAngle >= 112.5 && normAngle < 157.5
                  ? 'nesw-resize'
                  : 'ew-resize';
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
                  <circle cx={pt.x} cy={pt.y} r={11 / Math.min(1, zoom)} fill="transparent" />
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
              <g
                transform={`translate(${selectedOpening.x},${selectedOpening.y}) rotate(${selectedOpening.angle})`}
              >
                <RotationLollipop
                  x={0}
                  stemY={-6}
                  handleY={-28}
                  zoom={zoom}
                  rotateElAttr={`opening:${selectedOpening.id}`}
                />
              </g>
              {isDragging && (
                <g pointerEvents="none">
                  <rect
                    x={clamp(selectedOpening.x - 24, 8, CANVAS_WIDTH - 56)}
                    y={Math.max(8, selectedOpening.y - 54)}
                    width={48}
                    height={18}
                    rx={4}
                    fill={ISO_COLORS.blue}
                  />
                  <text
                    x={clamp(selectedOpening.x, 32, CANVAS_WIDTH - 32)}
                    y={Math.max(20, selectedOpening.y - 42)}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={700}
                    fill="#ffffff"
                  >
                    {isRotating
                      ? `${Math.round(selectedOpening.angle)}°`
                      : `${selectedOpening.width} px`}
                  </text>
                </g>
              )}
            </g>
          );
        })()}

      {selectedWall &&
        (() => {
          const metrics = getWallMetrics(selectedWall);
          return (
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
              <g transform={`rotate(${metrics.angleDeg} ${metrics.cx} ${metrics.cy})`}>
                <RotationLollipop
                  x={metrics.cx}
                  stemY={metrics.cy}
                  handleY={metrics.cy - 26}
                  zoom={zoom}
                  rotateElAttr={`wall:${selectedWall.id}`}
                />
              </g>
              {isDragging && (
                <g pointerEvents="none">
                  <rect
                    x={clamp(metrics.cx - 42, 8, CANVAS_WIDTH - 92)}
                    y={Math.max(8, metrics.cy - 54)}
                    width={84}
                    height={18}
                    rx={4}
                    fill={ISO_COLORS.blue}
                  />
                  <text
                    x={clamp(metrics.cx, 50, CANVAS_WIDTH - 50)}
                    y={Math.max(20, metrics.cy - 42)}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={700}
                    fill="#ffffff"
                  >
                    {metrics.length} px · {Math.round(metrics.angleDeg)}°
                  </text>
                </g>
              )}
            </g>
          );
        })()}

      {selectedLabel &&
        (() => {
          const rot = selectedLabel.rotation ?? 0;
          const isNorth = selectedLabel.kind === 'north_arrow';
          const stemY = isNorth ? -19 : -12;
          const handleY = isNorth ? -35 : -28;
          return (
            <g>
              <g transform={`translate(${selectedLabel.x},${selectedLabel.y}) rotate(${rot})`}>
                <RotationLollipop
                  x={0}
                  stemY={stemY}
                  handleY={handleY}
                  zoom={zoom}
                  rotateElAttr={`label:${selectedLabel.id}`}
                />
              </g>
              {isRotating && (
                <g pointerEvents="none">
                  <rect
                    x={clamp(selectedLabel.x - 24, 8, CANVAS_WIDTH - 56)}
                    y={Math.max(8, selectedLabel.y - 60)}
                    width={48}
                    height={18}
                    rx={4}
                    fill={ISO_COLORS.blue}
                  />
                  <text
                    x={clamp(selectedLabel.x, 32, CANVAS_WIDTH - 32)}
                    y={Math.max(20, selectedLabel.y - 48)}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={700}
                    fill="#ffffff"
                  >
                    {Math.round(rot)}°
                  </text>
                </g>
              )}
            </g>
          );
        })()}

      {selectedPin && (
        <g>
          <g
            transform={`translate(${selectedPin.x},${selectedPin.y}) rotate(${selectedPin.facing})`}
          >
            <RotationLollipop
              x={0}
              stemY={-24}
              handleY={-36}
              zoom={zoom}
              rotateElAttr={`pin:${selectedPin.id}`}
            />
          </g>
          {isRotating && (
            <g pointerEvents="none">
              <rect
                x={clamp(selectedPin.x - 24, 8, CANVAS_WIDTH - 56)}
                y={Math.max(8, selectedPin.y - 62)}
                width={48}
                height={18}
                rx={4}
                fill={ISO_COLORS.blue}
              />
              <text
                x={clamp(selectedPin.x, 32, CANVAS_WIDTH - 32)}
                y={Math.max(20, selectedPin.y - 50)}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill="#ffffff"
              >
                {selectedPin.facing}°
              </text>
            </g>
          )}
        </g>
      )}
    </>
  );
}

export interface CanvasPlacementGhostsProps {
  plan: EvacuationPlanScene;
  tool: EditorTool;
  placeAngle: number;
  placeFacing: EvacuationDirection;
  hoverPoint: EvacuationPoint | null;
  shiftHeld?: boolean;
  activeRouteDrag: {
    startPt: EvacuationPoint;
    currentPt: EvacuationPoint;
    hasDragged: boolean;
    diagonal: boolean;
  } | null;
  activeDrawingRoute: EvacuationPoint[] | null;
  activeWallDrag: { startPt: EvacuationPoint; currentPt: EvacuationPoint } | null;
}

export function CanvasPlacementGhosts({
  plan,
  tool,
  placeAngle,
  placeFacing,
  hoverPoint,
  shiftHeld = false,
  activeRouteDrag,
  activeDrawingRoute,
  activeWallDrag,
}: CanvasPlacementGhostsProps) {
  return (
    <g pointerEvents="none">
      {tool.kind === 'route' &&
        activeRouteDrag?.hasDragged &&
        (() => {
          const snap = findRouteSnapTarget(activeRouteDrag.currentPt, plan);
          const end = snap ? { x: snap.x, y: snap.y } : activeRouteDrag.currentPt;
          const pts =
            activeRouteDrag.diagonal || shiftHeld
              ? [activeRouteDrag.startPt, end]
              : buildOrthogonalRoute(activeRouteDrag.startPt, end);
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
            : shiftHeld
              ? hoverPoint
              : Math.abs(hoverPoint.x - prev.x) >= Math.abs(hoverPoint.y - prev.y)
                ? { x: hoverPoint.x, y: prev.y }
                : { x: prev.x, y: hoverPoint.y };
          const same = next.x === prev.x && next.y === prev.y;
          const livePts = same
            ? activeDrawingRoute
            : shiftHeld
              ? [...activeDrawingRoute, next]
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

      {tool.kind === 'wall' &&
        activeWallDrag &&
        (() => {
          const metrics = getWallMetrics({
            x1: activeWallDrag.startPt.x,
            y1: activeWallDrag.startPt.y,
            x2: activeWallDrag.currentPt.x,
            y2: activeWallDrag.currentPt.y,
          });
          return (
            <>
              <line
                x1={activeWallDrag.startPt.x}
                y1={activeWallDrag.startPt.y}
                x2={activeWallDrag.currentPt.x}
                y2={activeWallDrag.currentPt.y}
                stroke={ISO_COLORS.blue}
                strokeWidth={4}
                strokeDasharray="6 4"
              />
              {metrics.length >= 20 && (
                <>
                  <rect
                    x={clamp(metrics.cx - 42, 8, CANVAS_WIDTH - 92)}
                    y={Math.max(8, metrics.cy - 28)}
                    width={84}
                    height={18}
                    rx={4}
                    fill={ISO_COLORS.blue}
                  />
                  <text
                    x={clamp(metrics.cx, 50, CANVAS_WIDTH - 50)}
                    y={Math.max(20, metrics.cy - 16)}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={700}
                    fill="#ffffff"
                  >
                    {metrics.length} px · {Math.round(metrics.angleDeg)}°
                  </text>
                </>
              )}
            </>
          );
        })()}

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
          const w = tool.roomKind === 'stairs' && tool.stairLayout === 'single' ? 100 : st.defaultW;
          const h = tool.roomKind === 'stairs' && tool.stairLayout === 'single' ? 160 : st.defaultH;
          const x = clamp(snapToGrid(hoverPoint.x - w / 2), 20, CANVAS_WIDTH - w - 20);
          const y = clamp(snapToGrid(hoverPoint.y - h / 2), 20, CANVAS_HEIGHT - h - 20);
          const isStairGhost =
            tool.roomKind === 'stairs' ||
            tool.roomKind === 'spiral_stairs' ||
            tool.roomKind === 'exterior_stairs';
          return (
            <g opacity={0.76}>
              {isStairGhost ? (
                <PosterElementsSvg
                  elements={buildRoomShapeElements({
                    id: 'ghost',
                    x,
                    y,
                    w,
                    h,
                    label: st.labelRo,
                    kind: tool.roomKind,
                    stairLayout: tool.stairLayout,
                  })}
                  prefix="ghost-room"
                />
              ) : (
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  fill={st.fill}
                  fillOpacity={0.65}
                  stroke={ISO_COLORS.blue}
                  strokeWidth={2.5}
                  strokeDasharray="7 4"
                />
              )}
              {isStairGhost && (
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  fill="none"
                  stroke={ISO_COLORS.blue}
                  strokeWidth={2.2}
                  strokeDasharray="7 4"
                />
              )}
              <text
                x={x + w / 2}
                y={y + h / 2 - 6}
                textAnchor="middle"
                fontSize={12.5}
                fontWeight={600}
                fill={ISO_COLORS.blue}
                stroke="#ffffff"
                strokeWidth={3.5}
                paintOrder="stroke"
              >
                {st.labelRo}
              </text>
              <text
                x={x + w / 2}
                y={y + h / 2 + 12}
                textAnchor="middle"
                fontSize={10.5}
                fill={ISO_COLORS.blue}
                stroke="#ffffff"
                strokeWidth={3}
                paintOrder="stroke"
              >
                {w} × {h}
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
          const snapped = snapOpeningToNearestWall(hoverPoint, plan.rooms, plan.walls, placeAngle);
          const displayX = snapped.snapped
            ? snapped.x
            : clamp(snapToGrid(hoverPoint.x), 20, CANVAS_WIDTH - 20);
          const displayY = snapped.snapped
            ? snapped.y
            : clamp(snapToGrid(hoverPoint.y), 20, CANVAS_HEIGHT - 20);
          const style = OPENING_STYLES[tool.openingKind];
          return (
            <g
              transform={`translate(${displayX},${displayY}) rotate(${snapped.angle})`}
              opacity={0.82}
            >
              <PosterElementsSvg
                elements={buildOpeningElements(
                  {
                    kind: tool.openingKind,
                    width: style.defaultWidth,
                    isExit: Boolean(tool.isExit) && tool.openingKind !== 'window',
                  },
                  { isGhost: true }
                )}
                prefix="ghost-opening"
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
        <g transform={`translate(${hoverPoint.x},${hoverPoint.y})`} opacity={0.8}>
          <path
            d="M 0 0 L -11 -24 A 24 24 0 0 1 11 -24 Z"
            fill="rgba(0,94,184,0.22)"
            stroke={ISO_COLORS.blue}
            strokeWidth={1.2}
            strokeDasharray="3 2"
            transform={`rotate(${placeFacing})`}
          />
          <circle cx={0} cy={0} r={13.5} fill="#ffffff" />
          <circle cx={0} cy={0} r={11} fill={ISO_COLORS.blue} />
          <circle cx={0} cy={0} r={4} fill="#ffffff" />
        </g>
      )}

      {(tool.kind === 'symbol' || tool.kind === 'inventory_symbol') &&
        hoverPoint &&
        (() => {
          const kind =
            tool.kind === 'inventory_symbol' ? syncedItemToSymbolKind(tool.item) : tool.symbolKind;
          const def = SYMBOL_BY_KIND[kind];
          const size = mapSymbolSize(def.kind);
          return (
            <g transform={`translate(${hoverPoint.x},${hoverPoint.y})`} opacity={0.76}>
              <rect
                x={-size / 2 - 4}
                y={-17}
                width={size + 8}
                height={34}
                rx={6}
                fill="rgba(0,94,184,0.08)"
                stroke={ISO_COLORS.blue}
                strokeWidth={2}
                strokeDasharray="4 3"
              />
              <VectorPrimitivesGroup primitives={def.svgPrimitives} size={size} centered />
            </g>
          );
        })()}

      {tool.kind === 'label' && hoverPoint && (
        <g transform={`translate(${hoverPoint.x},${hoverPoint.y})`} opacity={0.75}>
          {tool.labelKind === 'north_arrow' ? (
            <g transform={`rotate(${placeFacing})`}>
              <PosterElementsSvg
                elements={buildNorthArrowElements({
                  stroke: ISO_COLORS.blue,
                  fill: ISO_COLORS.blue,
                  includeLetter: false,
                })}
                prefix="ghost-north"
              />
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
  );
}
