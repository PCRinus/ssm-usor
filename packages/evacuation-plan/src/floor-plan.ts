import {
  clamp,
  computeSceneBounds,
  counterRotationForPoster,
  findPolygonLabelPoint,
  isPolygonRoom,
  normalizeAngleDeg,
  rotatePointAround,
  roundCoord,
} from './geometry';
import {
  estimateTextWidthMm,
  groupEl,
  lineEl,
  placedIconGroup,
  type PosterClipRect,
  type PosterElement,
  rectEl,
  textEl,
} from './poster-primitives';
import type {
  EvacuationOpening,
  EvacuationPillar,
  EvacuationPlanScene,
  EvacuationPoint,
  EvacuationPostingPoint,
  EvacuationRamp,
  EvacuationRoom,
  EvacuationStairLayout,
} from './schema';
import { ISO_COLORS, ROOM_STYLES, SYMBOL_BY_KIND } from './symbols';

export function resolveStairLayout(
  room: Pick<EvacuationRoom, 'kind' | 'stairLayout'>
): EvacuationStairLayout {
  if (room.stairLayout) return room.stairLayout;
  return room.kind === 'stairs' ? 'u_turn' : 'single';
}

function getUTurnLandingHeight(h: number): number {
  const innerH = Math.max(20, h - 3);
  return clamp(innerH * 0.28, 22, 46);
}

export function getRoomLabelAnchor(room: EvacuationRoom): EvacuationPoint {
  if (isPolygonRoom(room) && room.points) {
    return findPolygonLabelPoint(room.points);
  }
  const isUTurnStairs =
    (room.kind === 'stairs' || room.kind === 'exterior_stairs') &&
    resolveStairLayout(room) === 'u_turn';
  const base = {
    x: room.x + room.w / 2,
    y:
      room.kind === 'hallway'
        ? room.y + 22
        : room.kind === 'spiral_stairs'
          ? room.y + room.h - 12
          : isUTurnStairs
            ? room.y + 1.5 + getUTurnLandingHeight(room.h) * 0.5
            : room.y + room.h / 2,
  };
  const rot = room.rotation ?? 0;
  if (!rot) return base;
  const rotated = rotatePointAround(base, { x: room.x + room.w / 2, y: room.y + room.h / 2 }, rot);
  return { x: roundCoord(rotated.x), y: roundCoord(rotated.y) };
}

function buildArrowHeadPolygon(
  tipX: number,
  tipY: number,
  dirAngleRad: number,
  length: number,
  halfWidth: number,
  fill: string
): PosterElement {
  const cos = Math.cos(dirAngleRad);
  const sin = Math.sin(dirAngleRad);
  const baseX = tipX - cos * length;
  const baseY = tipY - sin * length;
  const px = -sin * halfWidth;
  const py = cos * halfWidth;
  return {
    type: 'polygon',
    points: [
      [roundCoord(tipX), roundCoord(tipY)],
      [roundCoord(baseX + px), roundCoord(baseY + py)],
      [roundCoord(baseX - px), roundCoord(baseY - py)],
    ],
    fill,
  };
}

function buildUTurnStairsElements(
  rx: number,
  ry: number,
  w: number,
  h: number,
  options: { isExterior: boolean; flip: boolean }
): PosterElement[] {
  const pad = 1.5;
  const left = rx + pad;
  const right = rx + w - pad;
  const top = ry + pad;
  const bottom = ry + h - pad;
  const innerW = right - left;
  const innerH = bottom - top;
  if (innerW < 24 || innerH < 36) return [];

  const treadStroke = options.isExterior ? '#15803d' : '#64748b';
  const accentStroke = options.isExterior ? '#007a45' : '#334155';
  const landingH = getUTurnLandingHeight(h);
  const flightTop = top + landingH;
  const flightH = bottom - flightTop;
  const gapW = clamp(innerW * 0.08, 6, 12);
  const cx = rx + w / 2;
  const gapLeft = cx - gapW / 2;
  const gapRight = cx + gapW / 2;

  const leftSpan = { x1: left, x2: gapLeft };
  const rightSpan = { x1: gapRight, x2: right };
  const f1 = options.flip ? rightSpan : leftSpan;
  const f2 = options.flip ? leftSpan : rightSpan;
  const f2InnerX = options.flip ? gapLeft : gapRight;
  const f2OuterX = options.flip ? left : right;

  const steps = clamp(Math.round(flightH / 12), 5, 11);
  const stepH = flightH / steps;
  const cutYOuter = flightTop + flightH * 0.62;
  const cutYInner = flightTop + flightH * 0.86;

  const els: PosterElement[] = [];

  for (let i = 0; i < steps; i += 1) {
    const sy = roundCoord(flightTop + i * stepH);
    els.push(lineEl(roundCoord(f1.x1), sy, roundCoord(f1.x2), sy, treadStroke, 1.1));
  }

  for (let i = 0; i < steps; i += 1) {
    const sy = roundCoord(flightTop + i * stepH);
    if (sy <= cutYOuter) {
      els.push(lineEl(roundCoord(f2.x1), sy, roundCoord(f2.x2), sy, treadStroke, 1.1));
    } else if (sy < cutYInner) {
      const t = (sy - cutYOuter) / (cutYInner - cutYOuter);
      const cutX = f2OuterX + (f2InnerX - f2OuterX) * t;
      els.push(lineEl(roundCoord(f2InnerX), sy, roundCoord(cutX), sy, treadStroke, 1.1));
    }
  }

  els.push({
    type: 'polygon',
    points: [
      [roundCoord(f2OuterX), roundCoord(cutYOuter)],
      [roundCoord(f2InnerX), roundCoord(cutYInner)],
      [roundCoord(f2InnerX), roundCoord(bottom)],
      [roundCoord(f2OuterX), roundCoord(bottom)],
    ],
    fill: '#ffffff',
    fillOpacity: 0.78,
  });

  els.push(
    lineEl(
      roundCoord(f2OuterX),
      roundCoord(cutYOuter),
      roundCoord(f2InnerX),
      roundCoord(cutYInner),
      accentStroke,
      1.6
    )
  );

  els.push(
    rectEl(roundCoord(gapLeft), roundCoord(flightTop), roundCoord(gapW), roundCoord(flightH), {
      fill: '#ffffff',
      stroke: accentStroke,
      strokeWidth: 1.2,
    })
  );

  const f1MidX = (f1.x1 + f1.x2) / 2;
  const f2MidX = (f2.x1 + f2.x2) / 2;
  const startY = bottom - stepH * 0.5;
  const landingMidY = top + landingH * 0.52;
  const cutAtMidY = (cutYInner + cutYOuter) / 2;
  const arrowLen = clamp(Math.min(f2.x2 - f2.x1, flightH) * 0.22, 7, 13);
  const arrowHalfW = clamp((f2.x2 - f2.x1) * 0.28, 5, 11);
  const tipY = Math.max(flightTop + arrowLen + 2, cutAtMidY - 1);

  els.push({
    type: 'polyline',
    points: [
      [roundCoord(f1MidX), roundCoord(startY)],
      [roundCoord(f1MidX), roundCoord(landingMidY)],
      [roundCoord(f2MidX), roundCoord(landingMidY)],
      [roundCoord(f2MidX), roundCoord(tipY - arrowLen * 0.6)],
    ],
    stroke: accentStroke,
    strokeWidth: 1.5,
    strokeLinejoin: 'miter',
  });

  els.push({
    type: 'circle',
    cx: roundCoord(f1MidX),
    cy: roundCoord(startY),
    r: 2.8,
    fill: '#ffffff',
    stroke: accentStroke,
    strokeWidth: 1.5,
  });

  els.push(buildArrowHeadPolygon(f2MidX, tipY, Math.PI / 2, arrowLen, arrowHalfW, accentStroke));

  return els;
}

function buildSingleFlightStairsElements(
  rx: number,
  ry: number,
  w: number,
  h: number,
  options: { isExterior: boolean; flip: boolean }
): PosterElement[] {
  const pad = 1.5;
  const left = rx + pad;
  const right = rx + w - pad;
  const top = ry + pad;
  const bottom = ry + h - pad;
  const innerW = right - left;
  const innerH = bottom - top;
  if (innerW < 18 || innerH < 18) return [];

  const treadStroke = options.isExterior ? '#15803d' : '#64748b';
  const accentStroke = options.isExterior ? '#007a45' : '#334155';
  const horizontal = w > h * 1.15;
  const stringerInset = options.isExterior ? 4 : 0;

  const els: PosterElement[] = [];

  if (horizontal) {
    const tTop = top + stringerInset;
    const tBottom = bottom - stringerInset;
    const steps = clamp(Math.round(innerW / 12), 5, 14);
    const stepW = innerW / steps;
    const dir = options.flip ? -1 : 1;
    const cutNearX = options.flip ? left + innerW * 0.24 : right - innerW * 0.24;
    const cutFarX = options.flip ? left + innerW * 0.08 : right - innerW * 0.08;

    for (let i = 1; i < steps; i += 1) {
      const sx = left + i * stepW;
      const inCutZone = options.flip
        ? sx < cutNearX && sx > cutFarX
        : sx > cutNearX && sx < cutFarX;
      const pastCut = options.flip ? sx <= cutFarX : sx >= cutFarX;
      if (pastCut) continue;
      if (inCutZone) {
        const t = Math.abs(sx - cutNearX) / Math.abs(cutFarX - cutNearX);
        const cutY = tTop + (tBottom - tTop) * t;
        els.push(
          lineEl(
            roundCoord(sx),
            roundCoord(cutY),
            roundCoord(sx),
            roundCoord(tBottom),
            treadStroke,
            1.1
          )
        );
      } else {
        els.push(
          lineEl(
            roundCoord(sx),
            roundCoord(tTop),
            roundCoord(sx),
            roundCoord(tBottom),
            treadStroke,
            1.1
          )
        );
      }
    }

    els.push({
      type: 'polygon',
      points: [
        [roundCoord(cutNearX), roundCoord(tTop)],
        [roundCoord(cutFarX), roundCoord(tBottom)],
        [roundCoord(options.flip ? left : right), roundCoord(tBottom)],
        [roundCoord(options.flip ? left : right), roundCoord(tTop)],
      ],
      fill: '#ffffff',
      fillOpacity: 0.72,
    });

    els.push(
      lineEl(
        roundCoord(cutNearX),
        roundCoord(tTop),
        roundCoord(cutFarX),
        roundCoord(tBottom),
        accentStroke,
        1.6
      )
    );

    if (options.isExterior) {
      els.push(
        lineEl(
          roundCoord(left),
          roundCoord(tTop),
          roundCoord(right),
          roundCoord(tTop),
          accentStroke,
          1.2
        ),
        lineEl(
          roundCoord(left),
          roundCoord(tBottom),
          roundCoord(right),
          roundCoord(tBottom),
          accentStroke,
          1.2
        )
      );
    }

    const midY = (tTop + tBottom) / 2;
    const startX = options.flip ? right - stepW * 0.5 : left + stepW * 0.5;
    const cutMidX = (cutNearX + cutFarX) / 2;
    const arrowLen = clamp(Math.min(innerW, tBottom - tTop) * 0.16, 7, 12);
    const arrowHalfW = clamp((tBottom - tTop) * 0.14, 5, 9);
    const tipX = cutMidX - dir * 1;

    els.push(
      lineEl(
        roundCoord(startX),
        roundCoord(midY),
        roundCoord(tipX - dir * arrowLen * 0.6),
        roundCoord(midY),
        accentStroke,
        1.5
      ),
      {
        type: 'circle',
        cx: roundCoord(startX),
        cy: roundCoord(midY),
        r: 2.8,
        fill: '#ffffff',
        stroke: accentStroke,
        strokeWidth: 1.5,
      },
      buildArrowHeadPolygon(tipX, midY, dir > 0 ? 0 : Math.PI, arrowLen, arrowHalfW, accentStroke)
    );
  } else {
    const tLeft = left + stringerInset;
    const tRight = right - stringerInset;
    const steps = clamp(Math.round(innerH / 12), 5, 14);
    const stepH = innerH / steps;
    const dir = options.flip ? 1 : -1;
    const cutNearY = options.flip ? bottom - innerH * 0.24 : top + innerH * 0.24;
    const cutFarY = options.flip ? bottom - innerH * 0.08 : top + innerH * 0.08;

    for (let i = 1; i < steps; i += 1) {
      const sy = top + i * stepH;
      const inCutZone = options.flip
        ? sy > cutNearY && sy < cutFarY
        : sy < cutNearY && sy > cutFarY;
      const pastCut = options.flip ? sy >= cutFarY : sy <= cutFarY;
      if (pastCut) continue;
      if (inCutZone) {
        const t = Math.abs(sy - cutNearY) / Math.abs(cutFarY - cutNearY);
        const cutX = tLeft + (tRight - tLeft) * t;
        els.push(
          lineEl(
            roundCoord(cutX),
            roundCoord(sy),
            roundCoord(tRight),
            roundCoord(sy),
            treadStroke,
            1.1
          )
        );
      } else {
        els.push(
          lineEl(
            roundCoord(tLeft),
            roundCoord(sy),
            roundCoord(tRight),
            roundCoord(sy),
            treadStroke,
            1.1
          )
        );
      }
    }

    els.push({
      type: 'polygon',
      points: [
        [roundCoord(tLeft), roundCoord(cutNearY)],
        [roundCoord(tRight), roundCoord(cutFarY)],
        [roundCoord(tRight), roundCoord(options.flip ? bottom : top)],
        [roundCoord(tLeft), roundCoord(options.flip ? bottom : top)],
      ],
      fill: '#ffffff',
      fillOpacity: 0.72,
    });

    els.push(
      lineEl(
        roundCoord(tLeft),
        roundCoord(cutNearY),
        roundCoord(tRight),
        roundCoord(cutFarY),
        accentStroke,
        1.6
      )
    );

    if (options.isExterior) {
      els.push(
        lineEl(
          roundCoord(tLeft),
          roundCoord(top),
          roundCoord(tLeft),
          roundCoord(bottom),
          accentStroke,
          1.2
        ),
        lineEl(
          roundCoord(tRight),
          roundCoord(top),
          roundCoord(tRight),
          roundCoord(bottom),
          accentStroke,
          1.2
        )
      );
    }

    const midX = (tLeft + tRight) / 2;
    const startY = options.flip ? top + stepH * 0.5 : bottom - stepH * 0.5;
    const cutMidY = (cutNearY + cutFarY) / 2;
    const arrowLen = clamp(Math.min(innerH, tRight - tLeft) * 0.16, 7, 12);
    const arrowHalfW = clamp((tRight - tLeft) * 0.14, 5, 9);
    const tipY = cutMidY - dir * 1;

    els.push(
      lineEl(
        roundCoord(midX),
        roundCoord(startY),
        roundCoord(midX),
        roundCoord(tipY - dir * arrowLen * 0.6),
        accentStroke,
        1.5
      ),
      {
        type: 'circle',
        cx: roundCoord(midX),
        cy: roundCoord(startY),
        r: 2.8,
        fill: '#ffffff',
        stroke: accentStroke,
        strokeWidth: 1.5,
      },
      buildArrowHeadPolygon(
        midX,
        tipY,
        dir > 0 ? Math.PI / 2 : -Math.PI / 2,
        arrowLen,
        arrowHalfW,
        accentStroke
      )
    );
  }

  return els;
}

function buildSpiralStairsElements(
  rx: number,
  ry: number,
  w: number,
  h: number,
  options: { flip: boolean }
): PosterElement[] {
  const scx = rx + w / 2;
  const scy = ry + (h - 14) / 2;
  const rad = Math.max(14, Math.min(w - 16, h - 26) * 0.46);
  const hubR = clamp(rad * 0.19, 5, 9);
  const dir = options.flip ? -1 : 1;
  const startDeg = 90;
  const sweepDeg = 285;
  const stepCount = 10;

  const els: PosterElement[] = [
    {
      type: 'circle',
      cx: roundCoord(scx),
      cy: roundCoord(scy),
      r: roundCoord(rad),
      fill: '#ffffff',
      stroke: '#334155',
      strokeWidth: 1.8,
    },
  ];

  for (let i = 0; i <= stepCount; i += 1) {
    const deg = startDeg + (dir * (sweepDeg * i)) / stepCount;
    const radA = (deg * Math.PI) / 180;
    const isEndCut = i === stepCount;
    els.push(
      lineEl(
        roundCoord(scx + Math.cos(radA) * hubR),
        roundCoord(scy + Math.sin(radA) * hubR),
        roundCoord(scx + Math.cos(radA) * rad),
        roundCoord(scy + Math.sin(radA) * rad),
        isEndCut ? '#334155' : '#64748b',
        isEndCut ? 1.8 : 1.1
      )
    );
  }

  const walkR = rad * 0.62;
  const arcStartDeg = startDeg + dir * 14;
  const arcEndDeg = startDeg + dir * (sweepDeg - 16);
  const arcSegments = 20;
  const arcPoints: [number, number][] = [];
  for (let i = 0; i <= arcSegments; i += 1) {
    const deg = arcStartDeg + ((arcEndDeg - arcStartDeg) * i) / arcSegments;
    const radA = (deg * Math.PI) / 180;
    arcPoints.push([
      roundCoord(scx + Math.cos(radA) * walkR),
      roundCoord(scy + Math.sin(radA) * walkR),
    ]);
  }
  els.push({
    type: 'polyline',
    points: arcPoints,
    stroke: '#334155',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  });

  const firstPt = arcPoints[0]!;
  els.push({
    type: 'circle',
    cx: firstPt[0],
    cy: firstPt[1],
    r: 2.6,
    fill: '#ffffff',
    stroke: '#334155',
    strokeWidth: 1.5,
  });

  const endRad = (arcEndDeg * Math.PI) / 180;
  const tangentRad = endRad + (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
  const tipX = scx + Math.cos(endRad) * walkR + Math.cos(tangentRad) * 3;
  const tipY = scy + Math.sin(endRad) * walkR + Math.sin(tangentRad) * 3;
  els.push(buildArrowHeadPolygon(tipX, tipY, tangentRad, 8.5, 4.5, '#334155'));

  els.push({
    type: 'circle',
    cx: roundCoord(scx),
    cy: roundCoord(scy),
    r: roundCoord(hubR),
    fill: '#cbd5e1',
    stroke: '#334155',
    strokeWidth: 1.6,
  });

  return els;
}

export function buildRoomShapeElements(room: EvacuationRoom): PosterElement[] {
  const style = ROOM_STYLES[room.kind];
  if (isPolygonRoom(room) && room.points) {
    return [
      {
        type: 'polygon',
        points: room.points.map((p) => [p.x, p.y] as const),
        fill: style.fill,
        stroke: style.stroke,
        strokeWidth: 3,
        strokeLinejoin: 'miter',
        strokeDash: room.kind === 'exterior' || room.kind === 'terrace_refuge' ? [8, 5] : undefined,
      },
    ];
  }
  const rot = room.rotation ?? 0;
  const cx = room.x + room.w / 2;
  const cy = room.y + room.h / 2;
  const rx = rot ? -room.w / 2 : room.x;
  const ry = rot ? -room.h / 2 : room.y;

  const elements: PosterElement[] = [
    rectEl(rx, ry, room.w, room.h, {
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: 3,
      strokeDash: room.kind === 'exterior' || room.kind === 'terrace_refuge' ? [8, 5] : undefined,
    }),
  ];

  if (room.kind === 'stairs' || room.kind === 'exterior_stairs') {
    const layout = resolveStairLayout(room);
    const stairOpts = {
      isExterior: room.kind === 'exterior_stairs',
      flip: Boolean(room.stairFlip),
    };
    elements.push(
      ...(layout === 'u_turn'
        ? buildUTurnStairsElements(rx, ry, room.w, room.h, stairOpts)
        : buildSingleFlightStairsElements(rx, ry, room.w, room.h, stairOpts))
    );
  } else if (room.kind === 'spiral_stairs') {
    elements.push(
      ...buildSpiralStairsElements(rx, ry, room.w, room.h, { flip: Boolean(room.stairFlip) })
    );
  } else if (room.kind === 'lift') {
    elements.push(
      lineEl(rx + 6, ry + 6, rx + room.w - 6, ry + room.h - 6, '#fca5a5', 1.5),
      lineEl(rx + room.w - 6, ry + 6, rx + 6, ry + room.h - 6, '#fca5a5', 1.5)
    );
  }

  if (rot) {
    return [groupEl(elements, { transform: { translateX: cx, translateY: cy, rotateDeg: rot } })];
  }
  return elements;
}

export function buildPillarElements(pillar: EvacuationPillar): PosterElement[] {
  const rot = pillar.rotation ?? 0;
  if (rot) {
    const cx = pillar.x + pillar.w / 2;
    const cy = pillar.y + pillar.h / 2;
    return [
      groupEl(
        [
          rectEl(-pillar.w / 2, -pillar.h / 2, pillar.w, pillar.h, {
            fill: '#334155',
            stroke: '#0f172a',
            strokeWidth: 1.5,
          }),
        ],
        { transform: { translateX: cx, translateY: cy, rotateDeg: rot } }
      ),
    ];
  }
  return [
    rectEl(pillar.x, pillar.y, pillar.w, pillar.h, {
      fill: '#334155',
      stroke: '#0f172a',
      strokeWidth: 1.5,
    }),
  ];
}

export function buildRampElements(ramp: EvacuationRamp): PosterElement[] {
  const rot = ramp.rotation ?? 0;
  const rcx = ramp.x + ramp.w / 2;
  const rcy = ramp.y + ramp.h / 2;
  const rx = rot ? -ramp.w / 2 : ramp.x;
  const ry = rot ? -ramp.h / 2 : ramp.y;
  const arrowCenterX = rot ? 0 : rcx;
  const arrowCenterY = rot ? 0 : rcy;
  const children: PosterElement[] = [
    rectEl(rx, ry, ramp.w, ramp.h, {
      fill: '#f1f5f9',
      stroke: '#475569',
      strokeWidth: 2,
    }),
    groupEl(
      [
        lineEl(0, 14, 0, -10, '#475569', 2.2),
        {
          type: 'polygon',
          points: [
            [0, -16],
            [-6, -6],
            [6, -6],
          ],
          fill: '#475569',
        },
      ],
      {
        transform: {
          translateX: arrowCenterX,
          translateY: arrowCenterY,
          rotateDeg: ramp.direction,
        },
      }
    ),
  ];
  if (rot) {
    return [groupEl(children, { transform: { translateX: rcx, translateY: rcy, rotateDeg: rot } })];
  }
  return children;
}

export function buildNorthArrowElements(
  options: { stroke?: string; fill?: string; includeLetter?: boolean } = {}
): PosterElement[] {
  const stroke = options.stroke ?? '#334155';
  const fill = options.fill ?? '#111827';
  const elements: PosterElement[] = [
    {
      type: 'circle',
      cx: 0,
      cy: 0,
      r: 14,
      fill: '#ffffff',
      stroke,
      strokeWidth: 1.6,
    },
    {
      type: 'polygon',
      points: [
        [0, -11],
        [-5, 6],
        [0, 2],
        [5, 6],
      ],
      fill,
    },
  ];
  if (options.includeLetter !== false) {
    elements.push(
      textEl(0, -17, 'N', 10, fill, {
        fontWeight: 'bold',
        anchor: 'middle',
      })
    );
  }
  return elements;
}

export interface OpeningRenderOptions {
  isSelected?: boolean;
  isGhost?: boolean;
}

export function buildOpeningElements(
  o: Pick<EvacuationOpening, 'kind' | 'width' | 'isExit' | 'flipSwing'>,
  options: OpeningRenderOptions = {}
): PosterElement[] {
  const isSelected = options.isSelected ?? false;
  const isGhost = options.isGhost ?? false;
  const len = o.width;
  const sw = o.flipSwing ? -1 : 1;
  const stroke = isGhost
    ? o.isExit
      ? ISO_COLORS.green
      : ISO_COLORS.blue
    : isSelected
      ? ISO_COLORS.blue
      : o.isExit
        ? ISO_COLORS.green
        : o.kind === 'fire_rated'
          ? ISO_COLORS.red
          : o.kind === 'window'
            ? '#0284c7'
            : '#1f2937';
  const strokeDash = isGhost ? [5, 3] : undefined;
  const swWidth = isSelected ? 3 : 2.2;

  const elements: PosterElement[] = [lineEl(-len / 2, 0, len / 2, 0, '#ffffff', 7.5)];

  if (o.kind === 'window') {
    const winStroke = isSelected ? ISO_COLORS.blue : '#0284c7';
    elements.push(
      rectEl(-len / 2, -3.5, len, 7, {
        fill: '#e0f2fe',
        stroke: winStroke,
        strokeWidth: isSelected ? 2.5 : 1.6,
        strokeDash,
      }),
      lineEl(-len / 2, 0, len / 2, 0, winStroke, 1)
    );
  } else if (o.kind === 'garage') {
    elements.push(
      rectEl(-len / 2, -5.5, len, 11, {
        fill: o.isExit ? '#dcfce7' : '#e2e8f0',
        stroke,
        strokeWidth: swWidth,
        strokeDash,
      })
    );
    const slats = Math.max(3, Math.floor(len / 20));
    for (let i = 1; i < slats; i += 1) {
      const sx = -len / 2 + (len / slats) * i;
      elements.push(lineEl(sx, -5.5, sx, 5.5, stroke, 1.1, { opacity: 0.65 }));
    }
  } else if (o.kind === 'sliding') {
    const leaf = len * 0.54;
    elements.push(
      lineEl(-len / 2, -4, len / 2, -4, stroke, 1, { opacity: 0.5 }),
      lineEl(-len / 2, 4, len / 2, 4, stroke, 1, { opacity: 0.5 }),
      rectEl(-len / 2, -3.5, leaf, 3.5, {
        fill: o.isExit ? ISO_COLORS.green : stroke,
        stroke,
        strokeWidth: 1,
        strokeDash,
      }),
      rectEl(len / 2 - leaf, 0.5, leaf, 3.5, {
        fill: '#ffffff',
        stroke,
        strokeWidth: 1.5,
        strokeDash,
      })
    );
  } else if (o.kind === 'revolving') {
    const r = Math.min(24, len * 0.42);
    elements.push(
      {
        type: 'circle',
        cx: 0,
        cy: 0,
        r,
        fill: '#ffffff',
        fillOpacity: 0.9,
        stroke,
        strokeWidth: swWidth,
        strokeDash,
      },
      lineEl(-r * 0.85, 0, r * 0.85, 0, stroke, 1.8),
      lineEl(0, -r * 0.85, 0, r * 0.85, stroke, 1.8)
    );
  } else if (o.kind === 'double') {
    const half = len / 2;
    const rad = half * 0.9;
    const fill = o.isExit ? '#dcfce7' : '#ffffff';
    const fillOpacity = o.isExit ? 0.45 : 0.85;
    elements.push(
      {
        type: 'path',
        d: `M ${-half} 0 L ${-half} ${sw * rad} A ${rad} ${rad} 0 0 ${sw > 0 ? 0 : 1} 0 0`,
        fill,
        fillOpacity,
        stroke,
        strokeWidth: swWidth,
        strokeDash,
      },
      {
        type: 'path',
        d: `M ${half} 0 L ${half} ${sw * rad} A ${rad} ${rad} 0 0 ${sw > 0 ? 1 : 0} 0 0`,
        fill,
        fillOpacity,
        stroke,
        strokeWidth: swWidth,
        strokeDash,
      }
    );
    if (o.isExit) {
      elements.push(lineEl(-half, 0, half, 0, ISO_COLORS.green, 3.5, { strokeDash: [4, 3] }));
    }
  } else {
    const rad = len * 0.85;
    const fill = o.isExit ? '#dcfce7' : o.kind === 'fire_rated' ? '#fee2e2' : '#ffffff';
    const fillOpacity = o.isExit || o.kind === 'fire_rated' ? 0.45 : 0.85;
    elements.push({
      type: 'path',
      d: `M ${-len / 2} 0 L ${-len / 2} ${sw * rad} A ${rad} ${rad} 0 0 ${sw > 0 ? 0 : 1} ${len / 2} 0`,
      fill,
      fillOpacity,
      stroke,
      strokeWidth: swWidth,
      strokeDash,
    });
    if (o.kind === 'fire_rated') {
      elements.push(lineEl(-len / 2, 0, len / 2, 0, ISO_COLORS.red, 2.4));
    }
    if (o.isExit) {
      elements.push(lineEl(-len / 2, 0, len / 2, 0, ISO_COLORS.green, 3.5, { strokeDash: [4, 3] }));
    }
  }

  return elements;
}

export function arrowheadPolygon(
  tipX: number,
  tipY: number,
  angleRad: number,
  len: number,
  halfW: number
): PosterElement {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const bx = tipX - cos * len;
  const by = tipY - sin * len;
  const px = -sin * halfW;
  const py = cos * halfW;
  return {
    type: 'polygon',
    points: [
      [tipX, tipY],
      [bx + px, by + py],
      [bx - px, by - py],
    ],
    fill: ISO_COLORS.green,
  };
}

export function buildFloorSchematicElements(
  plan: EvacuationPlanScene,
  box: PosterClipRect,
  activePin: EvacuationPostingPoint | null,
  rotationDeg: number
): PosterElement {
  const bounds = computeSceneBounds(plan);
  const center = { x: bounds.cx, y: bounds.cy };

  const corners = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
  ].map((pt) => rotatePointAround(pt, center, rotationDeg));

  const rotMinX = Math.min(...corners.map((c) => c.x));
  const rotMaxX = Math.max(...corners.map((c) => c.x));
  const rotMinY = Math.min(...corners.map((c) => c.y));
  const rotMaxY = Math.max(...corners.map((c) => c.y));
  const rotW = Math.max(40, rotMaxX - rotMinX);
  const rotH = Math.max(40, rotMaxY - rotMinY);

  const padMm = 4;
  const availW = Math.max(10, box.w - padMm * 2);
  const availH = Math.max(10, box.h - padMm * 2);
  const scale = Math.min(availW / rotW, availH / rotH);
  const invRot = counterRotationForPoster(rotationDeg);

  const sceneChildren: PosterElement[] = [];
  const roomLabels: PosterElement[] = [];

  for (const r of plan.rooms) {
    sceneChildren.push(...buildRoomShapeElements(r));

    if (r.label.trim()) {
      const anchor = getRoomLabelAnchor(r);
      const labelText = r.label.trim();
      const pillW = Math.max(28, estimateTextWidthMm(labelText, 12.5, true) + 12);
      const pillH = 18;
      roomLabels.push(
        groupEl(
          [
            rectEl(-pillW / 2, -pillH / 2, pillW, pillH, {
              rx: 4,
              fill: '#ffffff',
              fillOpacity: 0.86,
            }),
            textEl(0, 4, labelText, 12.5, r.kind === 'lift' ? '#991b1b' : '#334155', {
              fontWeight: 'bold',
              anchor: 'middle',
            }),
          ],
          { transform: { translateX: anchor.x, translateY: anchor.y, rotateDeg: invRot } }
        )
      );
    }
  }

  for (const w of plan.walls) {
    sceneChildren.push(
      lineEl(w.x1, w.y1, w.x2, w.y2, '#1f2937', w.thickness ?? 4, { strokeLinecap: 'square' })
    );
  }

  for (const pillar of plan.pillars) {
    sceneChildren.push(...buildPillarElements(pillar));
  }

  for (const ramp of plan.ramps) {
    sceneChildren.push(...buildRampElements(ramp));
    if (ramp.label?.trim()) {
      const labelBase = { x: ramp.x + ramp.w / 2, y: ramp.y + ramp.h - 10 };
      const labelPos = ramp.rotation
        ? rotatePointAround(
            labelBase,
            { x: ramp.x + ramp.w / 2, y: ramp.y + ramp.h / 2 },
            ramp.rotation
          )
        : labelBase;
      sceneChildren.push(
        groupEl(
          [textEl(0, 3, ramp.label, 10, '#334155', { fontWeight: 'bold', anchor: 'middle' })],
          {
            transform: {
              translateX: roundCoord(labelPos.x),
              translateY: roundCoord(labelPos.y),
              rotateDeg: invRot,
            },
          }
        )
      );
    }
  }

  for (const o of plan.openings) {
    sceneChildren.push(
      groupEl(buildOpeningElements(o), {
        transform: {
          translateX: o.x,
          translateY: o.y,
          rotateDeg: o.angle,
        },
      })
    );
  }

  for (const rt of plan.routes) {
    if (rt.points.length < 2) continue;
    const pts: [number, number][] = rt.points.map((p) => [p.x, p.y]);
    sceneChildren.push({
      type: 'polyline',
      points: pts,
      stroke: ISO_COLORS.green,
      strokeWidth: rt.kind === 'primary' ? 4.5 : 3.2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      strokeDash: rt.kind === 'secondary' ? [9, 6] : undefined,
    });

    for (let i = 0; i < rt.points.length - 1; i += 1) {
      const a = rt.points[i];
      const b = rt.points[i + 1];
      if (!a || !b) continue;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      if (dist >= 90) {
        sceneChildren.push(arrowheadPolygon((a.x + b.x) / 2, (a.y + b.y) / 2, ang, 11, 5));
      }
      if (i === rt.points.length - 2 && dist > 4) {
        sceneChildren.push(arrowheadPolygon(b.x, b.y, ang, 13, 6));
      }
    }
  }

  sceneChildren.push(...roomLabels);

  for (const lbl of plan.labels) {
    if (lbl.kind === 'north_arrow') {
      sceneChildren.push(
        groupEl(buildNorthArrowElements(), {
          transform: { translateX: lbl.x, translateY: lbl.y, rotateDeg: lbl.rotation ?? 0 },
        })
      );
    } else if (lbl.text.trim()) {
      const size = lbl.size === 'lg' ? 15 : lbl.size === 'sm' ? 10.5 : 12.5;
      const baseRot = lbl.rotation ?? 0;
      const worldAngle = normalizeAngleDeg(rotationDeg + baseRot);
      const effectiveRot = normalizeAngleDeg(
        baseRot + (worldAngle > 90 && worldAngle < 270 ? 180 : 0)
      );
      sceneChildren.push(
        groupEl(
          [
            textEl(0, size * 0.35, lbl.text, size, '#475569', {
              fontWeight: 'bold',
              anchor: 'middle',
            }),
          ],
          {
            transform: {
              translateX: lbl.x,
              translateY: lbl.y,
              rotateDeg: effectiveRot,
            },
          }
        )
      );
    }
  }

  for (const sym of plan.symbols) {
    const def = SYMBOL_BY_KIND[sym.kind];
    const children: PosterElement[] = [placedIconGroup(def.svgPrimitives, -13, -13, 26)];
    if (sym.label?.trim()) {
      const badgeW = Math.max(36, sym.label.trim().length * 6.2 + 10);
      children.push(
        rectEl(-badgeW / 2, 14.5, badgeW, 13.5, {
          rx: 3,
          fill: '#ffffff',
          fillOpacity: 0.94,
          stroke: '#cbd5e1',
          strokeWidth: 0.9,
        }),
        textEl(0, 24, sym.label.trim(), 9.2, '#1f2937', { fontWeight: 'bold', anchor: 'middle' })
      );
    }
    sceneChildren.push(
      groupEl(children, { transform: { translateX: sym.x, translateY: sym.y, rotateDeg: invRot } })
    );
  }

  const pinsToDraw = activePin ? [activePin] : plan.postingPoints;
  for (const pin of pinsToDraw) {
    const bw = 82;
    sceneChildren.push(
      groupEl(
        [
          {
            type: 'circle',
            cx: 0,
            cy: 0,
            r: 12,
            fill: ISO_COLORS.blue,
            fillOpacity: 0.22,
            stroke: ISO_COLORS.blue,
            strokeWidth: 2.5,
          },
          { type: 'circle', cx: 0, cy: 0, r: 5, fill: ISO_COLORS.blue },
          rectEl(-bw / 2, 14, bw, 15.5, { rx: 3, fill: ISO_COLORS.blue }),
          textEl(0, 24.5, 'VĂ AFLAȚI AICI', 8.6, '#ffffff', {
            fontWeight: 'bold',
            anchor: 'middle',
          }),
        ],
        { transform: { translateX: pin.x, translateY: pin.y, rotateDeg: invRot } }
      )
    );
  }

  return groupEl(
    [
      groupEl(
        [
          groupEl(sceneChildren, {
            transform: { translateX: -bounds.cx, translateY: -bounds.cy },
          }),
        ],
        {
          transform: {
            translateX: box.x + box.w / 2,
            translateY: box.y + box.h / 2,
            rotateDeg: rotationDeg,
            scale,
          },
        }
      ),
    ],
    { clipRect: box }
  );
}
