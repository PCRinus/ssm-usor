import { ISO_COLORS, type VectorPrimitive } from './symbols';

// Tinted backgrounds distinguish instructions from posted signs. PDF joins default to mitres,
// so separate round-capped strokes keep corners legible at print size.
const TINTS = {
  fire: { fill: '#fdeceb', edge: ISO_COLORS.red },
  evacuation: { fill: '#e5f3eb', edge: ISO_COLORS.green },
  earthquake: { fill: '#e8edf3', edge: '#1e293b' },
  emergencyNumber: { fill: '#e6eff9', edge: ISO_COLORS.blue },
} as const;

type Tint = (typeof TINTS)[keyof typeof TINTS];

const INK = ISO_COLORS.ink;

function tile(tint: Tint, inner: readonly VectorPrimitive[]): VectorPrimitive[] {
  return [
    {
      type: 'rect',
      x: 4,
      y: 4,
      width: 92,
      height: 92,
      rx: 16,
      fill: tint.fill,
      stroke: tint.edge,
      strokeWidth: 3.5,
    },
    ...inner,
  ];
}

function stroke(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  color: string = INK
): VectorPrimitive {
  return {
    type: 'line',
    x1,
    y1,
    x2,
    y2,
    stroke: color,
    strokeWidth: width,
    strokeLinecap: 'round',
  };
}

function curve(d: string, width: number, color: string = INK): VectorPrimitive {
  return { type: 'path', d, stroke: color, strokeWidth: width, strokeLinecap: 'round' };
}

function dot(cx: number, cy: number, r: number, fill: string = INK): VectorPrimitive {
  return { type: 'circle', cx, cy, r, fill };
}

function crossedOut(tint: Tint, inner: readonly VectorPrimitive[]): VectorPrimitive[] {
  return tile(tint, [
    ...inner,
    stroke(17, 17, 83, 83, 16, tint.fill),
    stroke(17, 17, 83, 83, 9, ISO_COLORS.red),
  ]);
}

function soundWaves(x: number, cy: number, color: string): VectorPrimitive[] {
  return [
    curve(`M${x} ${cy - 7} C${x + 4} ${cy - 3} ${x + 4} ${cy + 3} ${x} ${cy + 7}`, 5, color),
    curve(
      `M${x + 8} ${cy - 14} C${x + 16} ${cy - 6} ${x + 16} ${cy + 6} ${x + 8} ${cy + 14}`,
      5,
      color
    ),
  ];
}

function person(
  cx: number,
  headY: number,
  height: number,
  bodyFill: string = INK
): VectorPrimitive[] {
  const k = height / 60;
  const shoulder = headY + 11 * k;
  const hip = headY + 36 * k;
  return [
    dot(cx, headY, 7.5 * k),
    {
      type: 'path',
      d: `M${cx - 10 * k} ${hip} L${cx - 10 * k} ${shoulder + 6 * k} C${cx - 10 * k} ${shoulder} ${cx - 6 * k} ${shoulder - 1 * k} ${cx} ${shoulder - 1 * k} C${cx + 6 * k} ${shoulder - 1 * k} ${cx + 10 * k} ${shoulder} ${cx + 10 * k} ${shoulder + 6 * k} L${cx + 10 * k} ${hip} Z`,
      fill: bodyFill,
      stroke: INK,
      strokeWidth: bodyFill === INK ? 0 : 3,
    },
    stroke(cx - 5 * k, hip, cx - 5 * k, headY + 58 * k, 7.5 * k),
    stroke(cx + 5 * k, hip, cx + 5 * k, headY + 58 * k, 7.5 * k),
  ];
}

function alertOthers(tint: Tint): VectorPrimitive[] {
  return tile(tint, [
    ...person(28, 30, 54),
    {
      type: 'polygon',
      points: [
        [40, 44],
        [48, 38],
        [48, 50],
      ],
      fill: INK,
    },
    ...soundWaves(52, 44, tint.edge),
    ...person(80, 40, 42),
  ]);
}

const HANDSET =
  'M34 22 C40 19 46 26 48 32 C50 37 46 41 43 43 C47 50 51 54 57 58 C59 55 63 51 68 53 C74 55 81 61 77 67 C73 74 62 76 52 70 C38 62 28 52 22 38 C18 28 24 21 34 22 Z';

export const INSTRUCTION_ICONS = {
  noFire: crossedOut(TINTS.fire, [
    { type: 'rect', x: 40, y: 56, width: 20, height: 30, rx: 2, fill: INK },
    stroke(50, 50, 50, 56, 3.5),
    {
      type: 'path',
      d: 'M50 12 C58 24 66 32 66 42 C66 50 59 54 50 54 C41 54 34 50 34 42 C34 32 42 24 50 12 Z',
      fill: INK,
    },
    {
      type: 'path',
      d: 'M50 30 C54 36 58 40 58 45 C58 49 54 51 50 51 C46 51 42 49 42 45 C42 40 46 36 50 30 Z',
      fill: '#f59e0b',
    },
  ]),
  noFaultElec: crossedOut(TINTS.fire, [
    { type: 'rect', x: 20, y: 38, width: 26, height: 26, rx: 5, fill: INK },
    { type: 'rect', x: 10, y: 42, width: 12, height: 5, fill: INK },
    { type: 'rect', x: 10, y: 55, width: 12, height: 5, fill: INK },
    stroke(46, 51, 56, 51, 7),
    stroke(74, 51, 86, 51, 7),
    {
      type: 'polygon',
      points: [
        [65, 33],
        [68, 45],
        [79, 40],
        [71, 51],
        [80, 62],
        [67, 57],
        [64, 69],
        [61, 57],
        [50, 62],
        [58, 51],
        [50, 40],
        [61, 45],
      ],
      fill: ISO_COLORS.yellow,
      stroke: INK,
      strokeWidth: 2.5,
    },
  ]),
  alertRed: alertOthers(TINTS.fire),
  alertGreen: alertOthers(TINTS.evacuation),
  phoneRed: tile(TINTS.fire, [
    { type: 'path', d: HANDSET, fill: INK },
    curve('M58 22 C65 24 70 29 72 36', 5, ISO_COLORS.red),
    curve('M60 12 C72 15 80 23 82 34', 5, ISO_COLORS.red),
  ]),
  phoneBlue: tile(TINTS.emergencyNumber, [
    { type: 'path', d: HANDSET, fill: INK },
    curve('M58 22 C65 24 70 29 72 36', 5, ISO_COLORS.blue),
    curve('M60 12 C72 15 80 23 82 34', 5, ISO_COLORS.blue),
  ]),
  crawlSmoke: tile(TINTS.fire, [
    {
      type: 'path',
      d: 'M10 34 L10 22 C14 13 24 12 30 17 C34 9 48 8 54 16 C60 9 74 10 78 18 C86 16 92 22 90 30 L90 34 Z',
      fill: '#6b7280',
    },
    dot(74, 56, 7.5),
    stroke(66, 62, 40, 62, 9),
    stroke(64, 64, 70, 82, 6.5),
    stroke(40, 62, 32, 80, 7),
    stroke(32, 80, 16, 82, 7),
  ]),
  shutOff: tile(TINTS.fire, [
    stroke(13, 66, 50, 66, 8),
    {
      type: 'polygon',
      points: [
        [16, 56],
        [29, 66],
        [16, 76],
      ],
      fill: INK,
    },
    {
      type: 'polygon',
      points: [
        [42, 56],
        [29, 66],
        [42, 76],
      ],
      fill: INK,
    },
    stroke(29, 66, 29, 46, 5),
    stroke(18, 42, 44, 42, 11),
    stroke(18, 42, 44, 42, 5, ISO_COLORS.yellow),
    {
      type: 'rect',
      x: 56,
      y: 24,
      width: 34,
      height: 54,
      rx: 5,
      fill: '#ffffff',
      stroke: INK,
      strokeWidth: 4.5,
    },
    { type: 'rect', x: 66, y: 50, width: 14, height: 20, rx: 3, fill: INK },
    {
      type: 'polygon',
      points: [
        [76, 30],
        [66, 42],
        [72, 42],
        [68, 50],
        [80, 37],
        [74, 37],
      ],
      fill: ISO_COLORS.red,
    },
  ]),
  followGreen: tile(TINTS.evacuation, [
    ...person(32, 24, 64, ISO_COLORS.yellow),
    stroke(24, 37, 24, 25, 6),
    stroke(24, 25, 18, 10, 6),
    stroke(40, 37, 46, 50, 6),
    ...person(70, 38, 50),
  ]),
  clearRoute: crossedOut(TINTS.fire, [
    {
      type: 'path',
      d: 'M23 56 H44 V76 H23 Z M49 56 H73 V76 H49 Z M37 33 H59 V52 H37 Z',
      fill: INK,
    },
  ]),
  exitGreen: tile(TINTS.evacuation, [
    { type: 'path', d: 'M19 80 V17 H81 V80 H73 V25 H27 V80 Z', fill: INK },
    { type: 'circle', cx: 50, cy: 37, r: 7, fill: INK },
    {
      type: 'path',
      d: 'M43 47 C47.67 45 52.33 45 57 47 L68 61 L63 65 L56 57 L56 65 L62 81 L54 83 L49 69 L46 83 L38 82 L43 62 V55 L36 65 L31 61 Z',
      fill: INK,
    },
  ]),
  exitAfterEq: tile(TINTS.earthquake, [
    { type: 'circle', cx: 50, cy: 41, r: 23, stroke: INK, strokeWidth: 5 },
    {
      type: 'path',
      d: 'M50 25 V42 L61 49',
      stroke: INK,
      strokeWidth: 5,
      strokeLinecap: 'round',
    },
    {
      type: 'path',
      d: 'M16 77 H24 L29 67 L36 85 L41 72 L46 77 H84',
      stroke: INK,
      strokeWidth: 4,
      strokeLinejoin: 'round',
    },
  ]),
  noStairsEq: crossedOut(TINTS.earthquake, [
    {
      type: 'polygon',
      points: [
        [16, 80],
        [16, 66],
        [34, 66],
        [34, 52],
        [52, 52],
        [52, 38],
        [70, 38],
        [70, 24],
        [86, 24],
        [86, 80],
      ],
      fill: INK,
    },
  ]),
  protectHead: tile(TINTS.earthquake, [
    dot(50, 47, 9.5),
    stroke(38, 64, 22, 46, 7.5),
    stroke(22, 46, 42, 35, 7.5),
    stroke(62, 64, 78, 46, 7.5),
    stroke(78, 46, 58, 35, 7.5),
    {
      type: 'path',
      d: 'M32 88 L34 70 C35 63 41 60 50 60 C59 60 65 63 66 70 L68 88 Z',
      fill: INK,
    },
  ]),
  shelter: tile(TINTS.earthquake, [
    { type: 'rect', x: 10, y: 24, width: 80, height: 9, rx: 2, fill: INK },
    { type: 'rect', x: 15, y: 33, width: 7, height: 55, fill: INK },
    { type: 'rect', x: 78, y: 33, width: 7, height: 55, fill: INK },
    dot(33, 76, 6.5),
    curve('M40 69 C48 55 62 57 66 71', 9),
    stroke(66, 71, 60, 85, 8),
    stroke(60, 85, 73, 86, 7),
    curve('M47 61 C42 54 33 55 26 63', 6),
  ]),
  noNearBldg: tile(TINTS.earthquake, [
    {
      type: 'polygon',
      points: [
        [10, 86],
        [10, 24],
        [26, 18],
        [30, 30],
        [24, 42],
        [34, 54],
        [30, 66],
        [40, 72],
        [44, 86],
      ],
      fill: INK,
    },
    { type: 'rect', x: 15, y: 30, width: 6, height: 7, fill: TINTS.earthquake.fill },
    { type: 'rect', x: 15, y: 48, width: 6, height: 7, fill: TINTS.earthquake.fill },
    { type: 'rect', x: 15, y: 66, width: 6, height: 7, fill: TINTS.earthquake.fill },
    { type: 'rect', x: 38, y: 34, width: 6, height: 6, fill: INK },
    { type: 'rect', x: 44, y: 50, width: 5, height: 5, fill: INK },
    ...person(76, 26, 50),
    stroke(52, 86, 70, 86, 4),
    {
      type: 'polygon',
      points: [
        [48, 86],
        [56, 81.5],
        [56, 90.5],
      ],
      fill: INK,
    },
    {
      type: 'polygon',
      points: [
        [74, 86],
        [66, 81.5],
        [66, 90.5],
      ],
      fill: INK,
    },
  ]),
} satisfies Record<string, readonly VectorPrimitive[]>;
