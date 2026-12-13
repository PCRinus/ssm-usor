// Provenance: all 37 pictograms below are original clean-room vector geometry authored and owned
// by SSM Ușor following public H.G. 971/2006 and SR EN ISO 7010 visual conventions (no copied
// third-party or copyrighted ISO files).
import type { EvacuationOpeningKind, EvacuationRoomKind, EvacuationSymbolKind } from './schema';

export type VectorPrimitive =
  | {
      type: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      rx?: number;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      strokeDasharray?: readonly number[];
      fillOpacity?: number;
    }
  | {
      type: 'circle';
      cx: number;
      cy: number;
      r: number;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      fillOpacity?: number;
    }
  | {
      type: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke: string;
      strokeWidth: number;
      strokeLinecap?: 'round' | 'butt' | 'square';
      strokeDasharray?: readonly number[];
    }
  | {
      type: 'polygon';
      points: readonly (readonly [number, number])[];
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      strokeLinejoin?: 'round' | 'miter' | 'bevel';
    }
  | {
      type: 'polyline';
      points: readonly (readonly [number, number])[];
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      strokeLinecap?: 'round' | 'butt' | 'square';
      strokeLinejoin?: 'round' | 'miter' | 'bevel';
      strokeDasharray?: readonly number[];
    }
  | {
      type: 'path';
      d: string;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      strokeLinecap?: 'round' | 'butt' | 'square';
      strokeLinejoin?: 'round' | 'miter' | 'bevel';
    }
  | {
      type: 'text';
      x: number;
      y: number;
      text: string;
      fontSize: number;
      fontWeight?: 'normal' | 'bold';
      fill: string;
      anchor?: 'start' | 'middle' | 'end';
    };

export const ISO_COLORS = {
  red: '#c41e24',
  green: '#007a45',
  yellow: '#f4c400',
  blue: '#005eb8',
  ink: '#111827',
  slate: '#334155',
  white: '#ffffff',
} as const;

export const paletteCategories = [
  'spaces',
  'openings',
  'fire_defence',
  'first_aid_evacuation',
  'utilities_hazards',
] as const;
export type PaletteCategory = (typeof paletteCategories)[number];

export const PALETTE_CATEGORY_LABELS: Record<PaletteCategory, string> = {
  spaces: 'Spații și circulații',
  openings: 'Uși, porți și ferestre',
  fire_defence: 'Mijloace de apărare',
  first_aid_evacuation: 'Prim ajutor și evacuare',
  utilities_hazards: 'Utilități și pericole',
};

export interface SymbolDefinition {
  kind: EvacuationSymbolKind;
  isoCode?: string;
  labelRo: string;
  labelEn: string;
  shortRo: string;
  category: 'fire_defence' | 'first_aid_evacuation' | 'utilities_hazards';
  searchTerms: readonly string[];
  defaultLabel?: string;
  svgPrimitives: readonly VectorPrimitive[];
}

export const fireEquipmentKindValues = [
  'extinguisher',
  'sand_box',
  'fire_post',
  'fire_blanket',
  'other',
] as const;
export type FireEquipmentKindLike = (typeof fireEquipmentKindValues)[number];

export const fireInstallationKindValues = [
  'detection_alarm',
  'interior_hydrants',
  'exterior_hydrants',
  'sprinklers',
  'smoke_exhaust',
  'emergency_lighting',
  'lightning_protection',
  'gas_detection',
  'other',
] as const;
export type FireInstallationKindLike = (typeof fireInstallationKindValues)[number];

export const buildingWideInstallationKinds: readonly FireInstallationKindLike[] = [
  'lightning_protection',
  'emergency_lighting',
];

export function isBuildingWideInstallationKind(kind: FireInstallationKindLike): boolean {
  return buildingWideInstallationKinds.includes(kind);
}

export function equipmentKindToSymbolKind(
  kind: FireEquipmentKindLike,
  options?: { wheeled?: boolean }
): EvacuationSymbolKind {
  switch (kind) {
    case 'extinguisher':
      return options?.wheeled ? 'extinguisher_wheeled' : 'extinguisher';
    case 'sand_box':
      return 'sand_box';
    case 'fire_post':
      return 'fire_post';
    case 'fire_blanket':
      return 'fire_blanket';
    case 'other':
      return 'equipment_other';
  }
}

export function installationKindToSymbolKind(kind: FireInstallationKindLike): EvacuationSymbolKind {
  switch (kind) {
    case 'detection_alarm':
      return 'alarm_panel';
    case 'interior_hydrants':
      return 'hydrant_interior';
    case 'exterior_hydrants':
      return 'hydrant_exterior';
    case 'sprinklers':
      return 'sprinkler_station';
    case 'smoke_exhaust':
      return 'smoke_exhaust';
    case 'emergency_lighting':
      return 'emergency_lighting';
    case 'lightning_protection':
      return 'lightning_protection';
    case 'gas_detection':
      return 'gas_detection';
    case 'other':
      return 'installation_other';
  }
}

export function installationKindToSymbolKinds(
  kind: FireInstallationKindLike
): readonly EvacuationSymbolKind[] {
  if (kind === 'detection_alarm') {
    return ['alarm_panel', 'alarm_button'];
  }
  return [installationKindToSymbolKind(kind)];
}

const F_BG: VectorPrimitive = {
  type: 'rect',
  x: 2,
  y: 2,
  width: 96,
  height: 96,
  rx: 8,
  fill: ISO_COLORS.red,
};

const F_FLAME: VectorPrimitive = {
  type: 'path',
  d: 'M78 10 C76 17 70 20 70 28 C70 34 74 38 79 38 C84 38 88 34 88 28 C88 23 85 19 82 15 C82 19 80 21 78 21 C79 17 79 14 78 10 Z',
  fill: ISO_COLORS.white,
};

const E_BG: VectorPrimitive = {
  type: 'rect',
  x: 2,
  y: 2,
  width: 96,
  height: 96,
  rx: 8,
  fill: ISO_COLORS.green,
};

const W_TRIANGLE: VectorPrimitive = {
  type: 'polygon',
  points: [
    [50, 9],
    [92, 87],
    [8, 87],
  ],
  fill: ISO_COLORS.yellow,
  stroke: ISO_COLORS.ink,
  strokeWidth: 7,
  strokeLinejoin: 'round',
};

const TECH_BG = (stroke: string = ISO_COLORS.ink): VectorPrimitive => ({
  type: 'rect',
  x: 4,
  y: 4,
  width: 92,
  height: 92,
  rx: 8,
  fill: ISO_COLORS.white,
  stroke,
  strokeWidth: 6,
});

export const SYMBOL_DEFINITIONS: readonly SymbolDefinition[] = [
  {
    kind: 'extinguisher',
    isoCode: 'F001',
    labelRo: 'Stingător portabil',
    labelEn: 'Fire extinguisher',
    shortRo: 'Stingător',
    category: 'fire_defence',
    defaultLabel: 'P6',
    searchTerms: ['stingator', 'extinctor', 'p6', 'g2', 'f001', 'incendiu'],
    svgPrimitives: [
      F_BG,
      F_FLAME,
      {
        type: 'path',
        d: 'M36 44 C36 37 41 32 48 32 C55 32 60 37 60 44 L60 84 C60 86 58 88 56 88 L40 88 C38 88 36 86 36 84 Z',
        fill: ISO_COLORS.white,
      },
      { type: 'rect', x: 44, y: 23, width: 8, height: 10, fill: ISO_COLORS.white },
      {
        type: 'path',
        d: 'M44 25 L61 25 L64 20',
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'path',
        d: 'M44 26 L31 26 C25 26 21 30 21 36 L21 52 L16 62 L27 62 L24 52 L24 37 C24 34 26 32 29 32 L44 32',
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
    ],
  },
  {
    kind: 'hydrant_interior',
    isoCode: 'F002',
    labelRo: 'Hidrant interior',
    labelEn: 'Fire hose reel',
    shortRo: 'Hidrant int.',
    category: 'fire_defence',
    defaultLabel: 'H1',
    searchTerms: ['hidrant', 'interior', 'furtun', 'f002', 'apa'],
    svgPrimitives: [
      F_BG,
      F_FLAME,
      {
        type: 'circle',
        cx: 43,
        cy: 52,
        r: 23,
        stroke: ISO_COLORS.white,
        strokeWidth: 7,
      },
      {
        type: 'circle',
        cx: 43,
        cy: 52,
        r: 10,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
      },
      { type: 'circle', cx: 43, cy: 52, r: 4, fill: ISO_COLORS.white },
      {
        type: 'polyline',
        points: [
          [43, 75],
          [69, 75],
          [69, 68],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'polygon',
        points: [
          [88, 69],
          [74, 62],
          [74, 76],
        ],
        fill: ISO_COLORS.white,
      },
    ],
  },
  {
    kind: 'alarm_button',
    isoCode: 'F005',
    labelRo: 'Buton manual de alarmare',
    labelEn: 'Fire alarm call point',
    shortRo: 'Buton alarmă',
    category: 'fire_defence',
    defaultLabel: 'B1',
    searchTerms: ['buton', 'alarma', 'alarmare', 'manual', 'f005', 'semnalizare'],
    svgPrimitives: [
      F_BG,
      F_FLAME,
      {
        type: 'rect',
        x: 18,
        y: 34,
        width: 48,
        height: 48,
        rx: 4,
        stroke: ISO_COLORS.white,
        strokeWidth: 6.5,
      },
      { type: 'circle', cx: 42, cy: 58, r: 11, fill: ISO_COLORS.white },
      { type: 'line', x1: 42, y1: 34, x2: 42, y2: 43, stroke: ISO_COLORS.white, strokeWidth: 5 },
      { type: 'line', x1: 42, y1: 73, x2: 42, y2: 82, stroke: ISO_COLORS.white, strokeWidth: 5 },
      { type: 'line', x1: 18, y1: 58, x2: 27, y2: 58, stroke: ISO_COLORS.white, strokeWidth: 5 },
      { type: 'line', x1: 57, y1: 58, x2: 66, y2: 58, stroke: ISO_COLORS.white, strokeWidth: 5 },
    ],
  },
  {
    kind: 'fire_blanket',
    isoCode: 'F016',
    labelRo: 'Pătură antifoc',
    labelEn: 'Fire blanket',
    shortRo: 'Pătură antifoc',
    category: 'fire_defence',
    searchTerms: ['patura', 'antifoc', 'f016', 'bucatarie'],
    svgPrimitives: [
      F_BG,
      F_FLAME,
      {
        type: 'rect',
        x: 18,
        y: 34,
        width: 44,
        height: 46,
        stroke: ISO_COLORS.white,
        strokeWidth: 6,
      },
      {
        type: 'line',
        x1: 28,
        y1: 47,
        x2: 52,
        y2: 47,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
      {
        type: 'line',
        x1: 28,
        y1: 59,
        x2: 52,
        y2: 59,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
      {
        type: 'path',
        d: 'M26 80 C30 70 50 70 54 80 Z',
        fill: ISO_COLORS.white,
      },
    ],
  },
  {
    kind: 'extinguisher_wheeled',
    isoCode: 'F009',
    labelRo: 'Stingător transportabil (carosabil)',
    labelEn: 'Wheeled fire extinguisher',
    shortRo: 'Sting. roți',
    category: 'fire_defence',
    defaultLabel: 'P50',
    searchTerms: ['stingator', 'carosabil', 'roti', 'p50', 'f009'],
    svgPrimitives: [
      F_BG,
      F_FLAME,
      {
        type: 'path',
        d: 'M34 38 C34 32 38 28 44 28 C50 28 54 32 54 38 L54 68 L34 68 Z',
        fill: ISO_COLORS.white,
      },
      {
        type: 'polyline',
        points: [
          [20, 26],
          [38, 26],
          [52, 74],
          [66, 74],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'line',
        x1: 35,
        y1: 68,
        x2: 26,
        y2: 84,
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
        strokeLinecap: 'round',
      },
      {
        type: 'circle',
        cx: 62,
        cy: 78,
        r: 10,
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
      },
    ],
  },
  {
    kind: 'alarm_panel',
    labelRo: 'Centrală detectare incendiu',
    labelEn: 'Fire alarm control panel',
    shortRo: 'Centrală CDI',
    category: 'fire_defence',
    defaultLabel: 'CDI',
    searchTerms: ['centrala', 'detectare', 'semnalizare', 'incendiu', 'cdi', 'alarma'],
    svgPrimitives: [
      F_BG,
      F_FLAME,
      {
        type: 'rect',
        x: 16,
        y: 34,
        width: 52,
        height: 48,
        rx: 4,
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
      },
      { type: 'rect', x: 24, y: 42, width: 36, height: 14, fill: ISO_COLORS.white },
      { type: 'circle', cx: 28, cy: 68, r: 4, fill: ISO_COLORS.white },
      { type: 'circle', cx: 42, cy: 68, r: 4, fill: ISO_COLORS.white },
      { type: 'circle', cx: 56, cy: 68, r: 4, fill: ISO_COLORS.white },
    ],
  },
  {
    kind: 'fire_post',
    isoCode: 'F004',
    labelRo: 'Pichet de incendiu',
    labelEn: 'Collection of fire-fighting equipment',
    shortRo: 'Pichet',
    category: 'fire_defence',
    searchTerms: ['pichet', 'panou', 'incendiu', 'f004', 'cange', 'topor'],
    svgPrimitives: [
      F_BG,
      F_FLAME,
      {
        type: 'rect',
        x: 14,
        y: 38,
        width: 56,
        height: 46,
        rx: 4,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
      },
      { type: 'rect', x: 22, y: 48, width: 12, height: 28, rx: 3, fill: ISO_COLORS.white },
      {
        type: 'line',
        x1: 44,
        y1: 46,
        x2: 44,
        y2: 76,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
      {
        type: 'polygon',
        points: [
          [44, 46],
          [60, 46],
          [56, 56],
          [44, 56],
        ],
        fill: ISO_COLORS.white,
      },
    ],
  },
  {
    kind: 'sand_box',
    labelRo: 'Ladă cu nisip',
    labelEn: 'Fire sand box',
    shortRo: 'Ladă nisip',
    category: 'fire_defence',
    searchTerms: ['lada', 'nisip', 'lopata', 'stingere'],
    svgPrimitives: [
      F_BG,
      {
        type: 'polygon',
        points: [
          [16, 46],
          [84, 46],
          [76, 82],
          [24, 82],
        ],
        fill: ISO_COLORS.white,
      },
      {
        type: 'path',
        d: 'M24 46 C34 30 66 30 76 46 Z',
        fill: '#fde047',
      },
      {
        type: 'text',
        x: 50,
        y: 71,
        text: 'NISIP',
        fontSize: 18,
        fontWeight: 'bold',
        fill: ISO_COLORS.red,
        anchor: 'middle',
      },
    ],
  },
  {
    kind: 'hydrant_exterior',
    labelRo: 'Hidrant exterior',
    labelEn: 'Exterior fire hydrant',
    shortRo: 'Hidrant ext.',
    category: 'fire_defence',
    defaultLabel: 'HE',
    searchTerms: ['hidrant', 'exterior', 'he', 'apa', 'pompieri'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.red),
      { type: 'rect', x: 38, y: 24, width: 24, height: 52, rx: 6, fill: ISO_COLORS.red },
      { type: 'rect', x: 24, y: 36, width: 52, height: 12, rx: 3, fill: ISO_COLORS.red },
      { type: 'rect', x: 30, y: 74, width: 40, height: 10, rx: 2, fill: ISO_COLORS.red },
      { type: 'circle', cx: 50, cy: 20, r: 7, fill: ISO_COLORS.red },
    ],
  },
  {
    kind: 'sprinkler_station',
    labelRo: 'Stație sprinklere',
    labelEn: 'Sprinkler control station',
    shortRo: 'Sprinklere',
    category: 'fire_defence',
    searchTerms: ['sprinkler', 'sprinklere', 'stingere', 'automata'],
    svgPrimitives: [
      F_BG,
      { type: 'rect', x: 45, y: 14, width: 10, height: 22, fill: ISO_COLORS.white },
      {
        type: 'polygon',
        points: [
          [26, 36],
          [74, 36],
          [66, 46],
          [34, 46],
        ],
        fill: ISO_COLORS.white,
      },
      {
        type: 'line',
        x1: 50,
        y1: 52,
        x2: 50,
        y2: 84,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeDasharray: [8, 7],
      },
      {
        type: 'line',
        x1: 38,
        y1: 52,
        x2: 22,
        y2: 82,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeDasharray: [8, 7],
      },
      {
        type: 'line',
        x1: 62,
        y1: 52,
        x2: 78,
        y2: 82,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeDasharray: [8, 7],
      },
    ],
  },
  {
    kind: 'smoke_exhaust',
    labelRo: 'Desfumare / evacuare fum',
    labelEn: 'Smoke exhaust command',
    shortRo: 'Desfumare',
    category: 'fire_defence',
    searchTerms: ['desfumare', 'fum', 'trapa', 'gaze', 'fierbinti'],
    svgPrimitives: [
      {
        type: 'rect',
        x: 4,
        y: 4,
        width: 92,
        height: 92,
        rx: 8,
        fill: '#ea580c',
        stroke: ISO_COLORS.ink,
        strokeWidth: 4,
      },
      {
        type: 'path',
        d: 'M30 78 C24 66 36 58 30 46',
        stroke: ISO_COLORS.white,
        strokeWidth: 6,
        strokeLinecap: 'round',
      },
      {
        type: 'path',
        d: 'M50 78 C44 66 56 58 50 46',
        stroke: ISO_COLORS.white,
        strokeWidth: 6,
        strokeLinecap: 'round',
      },
      {
        type: 'path',
        d: 'M70 78 C64 66 76 58 70 46',
        stroke: ISO_COLORS.white,
        strokeWidth: 6,
        strokeLinecap: 'round',
      },
      {
        type: 'polygon',
        points: [
          [50, 14],
          [68, 34],
          [32, 34],
        ],
        fill: ISO_COLORS.white,
      },
    ],
  },
  {
    kind: 'dry_riser',
    labelRo: 'Coloană uscată',
    labelEn: 'Dry riser inlet',
    shortRo: 'Col. uscată',
    category: 'fire_defence',
    defaultLabel: 'CU',
    searchTerms: ['coloana', 'uscata', 'cu', 'racord', 'pompieri'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.red),
      { type: 'circle', cx: 50, cy: 50, r: 30, stroke: ISO_COLORS.red, strokeWidth: 7 },
      {
        type: 'text',
        x: 50,
        y: 60,
        text: 'CU',
        fontSize: 30,
        fontWeight: 'bold',
        fill: ISO_COLORS.red,
        anchor: 'middle',
      },
    ],
  },
  {
    kind: 'gas_detection',
    labelRo: 'Detector / electrovană gaze',
    labelEn: 'Gas detection system',
    shortRo: 'Det. gaze',
    category: 'fire_defence',
    defaultLabel: 'GAZ',
    searchTerms: ['detector', 'gaze', 'electrovana', 'metan'],
    svgPrimitives: [
      TECH_BG('#b45309'),
      {
        type: 'circle',
        cx: 50,
        cy: 42,
        r: 22,
        fill: '#fef3c7',
        stroke: '#b45309',
        strokeWidth: 5,
      },
      {
        type: 'text',
        x: 50,
        y: 49,
        text: 'CH4',
        fontSize: 18,
        fontWeight: 'bold',
        fill: ISO_COLORS.ink,
        anchor: 'middle',
      },
      {
        type: 'text',
        x: 50,
        y: 83,
        text: 'GAZ',
        fontSize: 18,
        fontWeight: 'bold',
        fill: '#b45309',
        anchor: 'middle',
      },
    ],
  },
  {
    kind: 'emergency_lighting',
    labelRo: 'Iluminat de siguranță',
    labelEn: 'Emergency lighting',
    shortRo: 'Iluminat sig.',
    category: 'fire_defence',
    searchTerms: ['iluminat', 'siguranta', 'lampa', 'emergenta'],
    svgPrimitives: [
      E_BG,
      { type: 'rect', x: 18, y: 34, width: 64, height: 22, rx: 4, fill: ISO_COLORS.white },
      {
        type: 'line',
        x1: 30,
        y1: 64,
        x2: 24,
        y2: 80,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
      {
        type: 'line',
        x1: 50,
        y1: 64,
        x2: 50,
        y2: 82,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
      {
        type: 'line',
        x1: 70,
        y1: 64,
        x2: 76,
        y2: 80,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
    ],
  },
  {
    kind: 'lightning_protection',
    labelRo: 'Paratrăsnet / priză pământ',
    labelEn: 'Lightning protection',
    shortRo: 'Paratrăsnet',
    category: 'fire_defence',
    searchTerms: ['paratrasnet', 'trasnet', 'impamantare', 'priza', 'pamant'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.slate),
      {
        type: 'polygon',
        points: [
          [56, 14],
          [34, 52],
          [50, 52],
          [42, 84],
          [68, 44],
          [52, 44],
        ],
        fill: ISO_COLORS.red,
      },
    ],
  },
  {
    kind: 'equipment_other',
    labelRo: 'Alt mijloc de apărare',
    labelEn: 'Other fire-fighting equipment',
    shortRo: 'Alt mijloc',
    category: 'fire_defence',
    searchTerms: ['alt', 'mijloc', 'aparare', 'echipament'],
    svgPrimitives: [
      F_BG,
      F_FLAME,
      { type: 'circle', cx: 42, cy: 60, r: 22, stroke: ISO_COLORS.white, strokeWidth: 6 },
      {
        type: 'text',
        x: 42,
        y: 69,
        text: 'M',
        fontSize: 28,
        fontWeight: 'bold',
        fill: ISO_COLORS.white,
        anchor: 'middle',
      },
    ],
  },
  {
    kind: 'installation_other',
    labelRo: 'Altă instalație de apărare',
    labelEn: 'Other fire-safety installation',
    shortRo: 'Altă inst.',
    category: 'fire_defence',
    searchTerms: ['alta', 'instalatie', 'su', 'aparare'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.red),
      {
        type: 'rect',
        x: 22,
        y: 24,
        width: 56,
        height: 52,
        rx: 6,
        stroke: ISO_COLORS.red,
        strokeWidth: 6,
      },
      {
        type: 'text',
        x: 50,
        y: 60,
        text: 'INST',
        fontSize: 22,
        fontWeight: 'bold',
        fill: ISO_COLORS.red,
        anchor: 'middle',
      },
    ],
  },
  {
    kind: 'exit_sign_left',
    isoCode: 'E001',
    labelRo: 'Ieșire de urgență (stânga)',
    labelEn: 'Emergency exit (left)',
    shortRo: 'Ieșire ←',
    category: 'first_aid_evacuation',
    searchTerms: ['iesire', 'urgenta', 'stanga', 'e001', 'evacuare'],
    svgPrimitives: [
      E_BG,
      { type: 'rect', x: 16, y: 15, width: 26, height: 70, fill: ISO_COLORS.white },
      { type: 'circle', cx: 63, cy: 28, r: 8, fill: ISO_COLORS.white },
      {
        type: 'polyline',
        points: [
          [79, 52],
          [68, 42],
          [53, 48],
          [43, 41],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 7.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'polyline',
        points: [
          [61, 41],
          [65, 62],
          [50, 81],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 7.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'line',
        x1: 65,
        y1: 61,
        x2: 80,
        y2: 80,
        stroke: ISO_COLORS.white,
        strokeWidth: 7.5,
        strokeLinecap: 'round',
      },
    ],
  },
  {
    kind: 'exit_sign_right',
    isoCode: 'E002',
    labelRo: 'Ieșire de urgență (dreapta)',
    labelEn: 'Emergency exit (right)',
    shortRo: 'Ieșire →',
    category: 'first_aid_evacuation',
    searchTerms: ['iesire', 'urgenta', 'dreapta', 'e002', 'evacuare'],
    svgPrimitives: [
      E_BG,
      { type: 'rect', x: 58, y: 15, width: 26, height: 70, fill: ISO_COLORS.white },
      { type: 'circle', cx: 37, cy: 28, r: 8, fill: ISO_COLORS.white },
      {
        type: 'polyline',
        points: [
          [21, 52],
          [32, 42],
          [47, 48],
          [57, 41],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 7.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'polyline',
        points: [
          [39, 41],
          [35, 62],
          [50, 81],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 7.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'line',
        x1: 35,
        y1: 61,
        x2: 20,
        y2: 80,
        stroke: ISO_COLORS.white,
        strokeWidth: 7.5,
        strokeLinecap: 'round',
      },
    ],
  },
  {
    kind: 'assembly_point',
    isoCode: 'E007',
    labelRo: 'Punct de adunare',
    labelEn: 'Evacuation assembly point',
    shortRo: 'Adunare',
    category: 'first_aid_evacuation',
    searchTerms: ['adunare', 'punct', 'loc', 'e007', 'evacuare'],
    svgPrimitives: [
      E_BG,
      {
        type: 'polyline',
        points: [
          [12, 12],
          [28, 28],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
        strokeLinecap: 'round',
      },
      {
        type: 'polyline',
        points: [
          [28, 16],
          [28, 28],
          [16, 28],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'polyline',
        points: [
          [88, 12],
          [72, 28],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
        strokeLinecap: 'round',
      },
      {
        type: 'polyline',
        points: [
          [72, 16],
          [72, 28],
          [84, 28],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'polyline',
        points: [
          [12, 88],
          [28, 72],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
        strokeLinecap: 'round',
      },
      {
        type: 'polyline',
        points: [
          [16, 72],
          [28, 72],
          [28, 84],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'polyline',
        points: [
          [88, 88],
          [72, 72],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
        strokeLinecap: 'round',
      },
      {
        type: 'polyline',
        points: [
          [72, 84],
          [72, 72],
          [84, 72],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      { type: 'circle', cx: 50, cy: 38, r: 6.5, fill: ISO_COLORS.white },
      {
        type: 'path',
        d: 'M40 66 L40 54 C40 50 44 47 50 47 C56 47 60 50 60 54 L60 66 Z',
        fill: ISO_COLORS.white,
      },
      { type: 'circle', cx: 33, cy: 45, r: 5, fill: ISO_COLORS.white },
      {
        type: 'path',
        d: 'M26 66 L26 57 C26 54 29 52 33 52 C37 52 40 54 40 57 L40 66 Z',
        fill: ISO_COLORS.white,
      },
      { type: 'circle', cx: 67, cy: 45, r: 5, fill: ISO_COLORS.white },
      {
        type: 'path',
        d: 'M60 66 L60 57 C60 54 63 52 67 52 C71 52 74 54 74 57 L74 66 Z',
        fill: ISO_COLORS.white,
      },
    ],
  },
  {
    kind: 'first_aid',
    isoCode: 'E003',
    labelRo: 'Trusă de prim ajutor',
    labelEn: 'First aid',
    shortRo: 'Prim ajutor',
    category: 'first_aid_evacuation',
    searchTerms: ['prim', 'ajutor', 'trusa', 'medical', 'e003'],
    svgPrimitives: [
      E_BG,
      { type: 'rect', x: 39, y: 18, width: 22, height: 64, fill: ISO_COLORS.white },
      { type: 'rect', x: 18, y: 39, width: 64, height: 22, fill: ISO_COLORS.white },
    ],
  },
  {
    kind: 'aed',
    isoCode: 'E010',
    labelRo: 'Defibrilator (AED)',
    labelEn: 'Automated external defibrillator',
    shortRo: 'Defibrilator',
    category: 'first_aid_evacuation',
    searchTerms: ['defibrilator', 'aed', 'inima', 'e010'],
    svgPrimitives: [
      E_BG,
      {
        type: 'path',
        d: 'M50 82 C50 82 18 62 18 40 C18 29 26 21 36 21 C43 21 48 25 50 30 C52 25 57 21 64 21 C74 21 82 29 82 40 C82 62 50 82 50 82 Z',
        fill: ISO_COLORS.white,
      },
      {
        type: 'polygon',
        points: [
          [53, 32],
          [40, 53],
          [50, 53],
          [46, 70],
          [61, 48],
          [51, 48],
        ],
        fill: ISO_COLORS.green,
      },
      { type: 'rect', x: 75, y: 11, width: 6, height: 16, fill: ISO_COLORS.white },
      { type: 'rect', x: 70, y: 16, width: 16, height: 6, fill: ISO_COLORS.white },
    ],
  },
  {
    kind: 'eyewash',
    isoCode: 'E011',
    labelRo: 'Spălător ocular',
    labelEn: 'Eyewash station',
    shortRo: 'Spălător ochi',
    category: 'first_aid_evacuation',
    searchTerms: ['spalator', 'ocular', 'ochi', 'e011'],
    svgPrimitives: [
      E_BG,
      { type: 'rect', x: 74, y: 12, width: 6, height: 18, fill: ISO_COLORS.white },
      { type: 'rect', x: 68, y: 18, width: 18, height: 6, fill: ISO_COLORS.white },
      {
        type: 'path',
        d: 'M16 44 C26 28 54 28 64 44 C54 60 26 60 16 44 Z',
        stroke: ISO_COLORS.white,
        strokeWidth: 5.5,
      },
      { type: 'circle', cx: 40, cy: 44, r: 8, fill: ISO_COLORS.white },
      {
        type: 'line',
        x1: 30,
        y1: 64,
        x2: 24,
        y2: 82,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeDasharray: [6, 5],
      },
      {
        type: 'line',
        x1: 50,
        y1: 64,
        x2: 56,
        y2: 82,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeDasharray: [6, 5],
      },
    ],
  },
  {
    kind: 'safety_shower',
    isoCode: 'E012',
    labelRo: 'Duș de siguranță',
    labelEn: 'Safety shower',
    shortRo: 'Duș siguranță',
    category: 'first_aid_evacuation',
    searchTerms: ['dus', 'siguranta', 'chimic', 'e012'],
    svgPrimitives: [
      E_BG,
      { type: 'rect', x: 74, y: 12, width: 6, height: 18, fill: ISO_COLORS.white },
      { type: 'rect', x: 68, y: 18, width: 18, height: 6, fill: ISO_COLORS.white },
      {
        type: 'polyline',
        points: [
          [20, 22],
          [44, 22],
          [44, 34],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'polygon',
        points: [
          [28, 34],
          [60, 34],
          [54, 44],
          [34, 44],
        ],
        fill: ISO_COLORS.white,
      },
      {
        type: 'line',
        x1: 34,
        y1: 50,
        x2: 26,
        y2: 82,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeDasharray: [7, 6],
      },
      {
        type: 'line',
        x1: 44,
        y1: 50,
        x2: 44,
        y2: 84,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeDasharray: [7, 6],
      },
      {
        type: 'line',
        x1: 54,
        y1: 50,
        x2: 62,
        y2: 82,
        stroke: ISO_COLORS.white,
        strokeWidth: 5,
        strokeDasharray: [7, 6],
      },
    ],
  },
  {
    kind: 'stretcher',
    isoCode: 'E013',
    labelRo: 'Targă de evacuare',
    labelEn: 'Stretcher',
    shortRo: 'Targă',
    category: 'first_aid_evacuation',
    searchTerms: ['targa', 'brancarda', 'e013', 'prim ajutor'],
    svgPrimitives: [
      E_BG,
      { type: 'rect', x: 74, y: 12, width: 6, height: 18, fill: ISO_COLORS.white },
      { type: 'rect', x: 68, y: 18, width: 18, height: 6, fill: ISO_COLORS.white },
      { type: 'circle', cx: 28, cy: 48, r: 7, fill: ISO_COLORS.white },
      { type: 'rect', x: 38, y: 46, width: 40, height: 10, rx: 4, fill: ISO_COLORS.white },
      {
        type: 'line',
        x1: 12,
        y1: 64,
        x2: 88,
        y2: 64,
        stroke: ISO_COLORS.white,
        strokeWidth: 7,
        strokeLinecap: 'round',
      },
      {
        type: 'line',
        x1: 24,
        y1: 64,
        x2: 24,
        y2: 78,
        stroke: ISO_COLORS.white,
        strokeWidth: 6,
        strokeLinecap: 'round',
      },
      {
        type: 'line',
        x1: 76,
        y1: 64,
        x2: 76,
        y2: 78,
        stroke: ISO_COLORS.white,
        strokeWidth: 6,
        strokeLinecap: 'round',
      },
    ],
  },
  {
    kind: 'evacuation_chair',
    isoCode: 'E060',
    labelRo: 'Scaun de evacuare (dizabilități)',
    labelEn: 'Evacuation chair',
    shortRo: 'Scaun evac.',
    category: 'first_aid_evacuation',
    searchTerms: ['scaun', 'dizabilitati', 'refugiu', 'e060', 'evacuare'],
    svgPrimitives: [
      E_BG,
      { type: 'circle', cx: 42, cy: 26, r: 7, fill: ISO_COLORS.white },
      {
        type: 'polyline',
        points: [
          [42, 36],
          [42, 56],
          [66, 56],
          [72, 78],
        ],
        stroke: ISO_COLORS.white,
        strokeWidth: 7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      {
        type: 'circle',
        cx: 42,
        cy: 68,
        r: 15,
        stroke: ISO_COLORS.white,
        strokeWidth: 6,
      },
    ],
  },
  {
    kind: 'electrical_panel',
    isoCode: 'W012',
    labelRo: 'Tablou electric general',
    labelEn: 'Electrical panel / High voltage',
    shortRo: 'Tablou elec.',
    category: 'utilities_hazards',
    defaultLabel: 'TEG',
    searchTerms: ['tablou', 'electric', 'teg', 'curent', 'w012'],
    svgPrimitives: [
      W_TRIANGLE,
      {
        type: 'polygon',
        points: [
          [55, 30],
          [38, 56],
          [50, 56],
          [44, 77],
          [63, 49],
          [51, 49],
        ],
        fill: ISO_COLORS.ink,
      },
    ],
  },
  {
    kind: 'gas_valve',
    labelRo: 'Vană generală gaze',
    labelEn: 'Main gas shut-off valve',
    shortRo: 'Vană gaze',
    category: 'utilities_hazards',
    defaultLabel: 'GAZ',
    searchTerms: ['vana', 'robinet', 'gaze', 'oprire'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.ink),
      {
        type: 'polygon',
        points: [
          [18, 42],
          [50, 60],
          [18, 78],
        ],
        fill: ISO_COLORS.yellow,
        stroke: ISO_COLORS.ink,
        strokeWidth: 5,
        strokeLinejoin: 'round',
      },
      {
        type: 'polygon',
        points: [
          [82, 42],
          [50, 60],
          [82, 78],
        ],
        fill: ISO_COLORS.yellow,
        stroke: ISO_COLORS.ink,
        strokeWidth: 5,
        strokeLinejoin: 'round',
      },
      { type: 'line', x1: 50, y1: 60, x2: 50, y2: 24, stroke: ISO_COLORS.ink, strokeWidth: 6 },
      {
        type: 'line',
        x1: 28,
        y1: 24,
        x2: 72,
        y2: 24,
        stroke: ISO_COLORS.red,
        strokeWidth: 7,
        strokeLinecap: 'round',
      },
    ],
  },
  {
    kind: 'water_valve',
    labelRo: 'Vană generală apă',
    labelEn: 'Main water shut-off valve',
    shortRo: 'Vană apă',
    category: 'utilities_hazards',
    defaultLabel: 'APĂ',
    searchTerms: ['vana', 'robinet', 'apa', 'oprire'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.blue),
      {
        type: 'polygon',
        points: [
          [18, 42],
          [50, 60],
          [18, 78],
        ],
        fill: '#93c5fd',
        stroke: ISO_COLORS.blue,
        strokeWidth: 5,
        strokeLinejoin: 'round',
      },
      {
        type: 'polygon',
        points: [
          [82, 42],
          [50, 60],
          [82, 78],
        ],
        fill: '#93c5fd',
        stroke: ISO_COLORS.blue,
        strokeWidth: 5,
        strokeLinejoin: 'round',
      },
      { type: 'line', x1: 50, y1: 60, x2: 50, y2: 24, stroke: ISO_COLORS.blue, strokeWidth: 6 },
      {
        type: 'line',
        x1: 28,
        y1: 24,
        x2: 72,
        y2: 24,
        stroke: ISO_COLORS.blue,
        strokeWidth: 7,
        strokeLinecap: 'round',
      },
    ],
  },
  {
    kind: 'emergency_stop',
    labelRo: 'Oprire de urgență',
    labelEn: 'Emergency stop switch',
    shortRo: 'Oprire urg.',
    category: 'utilities_hazards',
    searchTerms: ['oprire', 'urgenta', 'buton', 'stop', 'avarie'],
    svgPrimitives: [
      {
        type: 'rect',
        x: 4,
        y: 4,
        width: 92,
        height: 92,
        rx: 8,
        fill: ISO_COLORS.yellow,
        stroke: ISO_COLORS.ink,
        strokeWidth: 5,
      },
      {
        type: 'circle',
        cx: 50,
        cy: 50,
        r: 28,
        fill: ISO_COLORS.red,
        stroke: ISO_COLORS.ink,
        strokeWidth: 4,
      },
      {
        type: 'text',
        x: 50,
        y: 57,
        text: 'STOP',
        fontSize: 18,
        fontWeight: 'bold',
        fill: ISO_COLORS.white,
        anchor: 'middle',
      },
    ],
  },
  {
    kind: 'no_lift',
    isoCode: 'P020',
    labelRo: 'Nu folosiți liftul în caz de incendiu',
    labelEn: 'Do not use lift in the event of fire',
    shortRo: 'Fără lift',
    category: 'utilities_hazards',
    searchTerms: ['lift', 'ascensor', 'interzis', 'p020'],
    svgPrimitives: [
      {
        type: 'circle',
        cx: 50,
        cy: 50,
        r: 43,
        fill: ISO_COLORS.white,
        stroke: ISO_COLORS.red,
        strokeWidth: 9,
      },
      {
        type: 'rect',
        x: 33,
        y: 29,
        width: 34,
        height: 42,
        stroke: ISO_COLORS.ink,
        strokeWidth: 5,
      },
      { type: 'circle', cx: 44, cy: 43, r: 3.5, fill: ISO_COLORS.ink },
      { type: 'rect', x: 40, y: 50, width: 8, height: 14, fill: ISO_COLORS.ink },
      { type: 'circle', cx: 56, cy: 43, r: 3.5, fill: ISO_COLORS.ink },
      { type: 'rect', x: 52, y: 50, width: 8, height: 14, fill: ISO_COLORS.ink },
      { type: 'line', x1: 20, y1: 20, x2: 80, y2: 80, stroke: ISO_COLORS.red, strokeWidth: 9 },
    ],
  },
  {
    kind: 'smoking_area',
    labelRo: 'Loc amenajat pentru fumat',
    labelEn: 'Designated smoking area',
    shortRo: 'Loc fumat',
    category: 'utilities_hazards',
    searchTerms: ['fumat', 'tigara', 'loc', 'amenajat'],
    svgPrimitives: [
      {
        type: 'rect',
        x: 4,
        y: 4,
        width: 92,
        height: 92,
        rx: 8,
        fill: '#1e293b',
      },
      { type: 'rect', x: 18, y: 54, width: 52, height: 14, fill: ISO_COLORS.white },
      { type: 'rect', x: 72, y: 54, width: 10, height: 14, fill: '#f59e0b' },
      {
        type: 'path',
        d: 'M74 46 C74 36 82 36 82 26',
        stroke: '#cbd5e1',
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
      {
        type: 'path',
        d: 'M62 46 C62 38 69 38 69 30',
        stroke: '#cbd5e1',
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
    ],
  },
  {
    kind: 'flammable',
    isoCode: 'W021',
    labelRo: 'Substanțe inflamabile',
    labelEn: 'Flammable material',
    shortRo: 'Inflamabil',
    category: 'utilities_hazards',
    searchTerms: ['inflamabil', 'foc', 'combustibil', 'w021'],
    svgPrimitives: [
      W_TRIANGLE,
      {
        type: 'path',
        d: 'M50 32 C53 43 64 46 64 60 C64 70 58 76 50 76 C42 76 36 70 36 60 C36 53 40 48 43 43 C43 48 46 51 49 51 C47 45 48 39 50 32 Z',
        fill: ISO_COLORS.ink,
      },
    ],
  },
  {
    kind: 'pressurized_gas',
    isoCode: 'W029',
    labelRo: 'Recipiente sub presiune',
    labelEn: 'Pressurized cylinder',
    shortRo: 'Presiune',
    category: 'utilities_hazards',
    searchTerms: ['presiune', 'butelie', 'gaz', 'recipient', 'w029'],
    svgPrimitives: [
      W_TRIANGLE,
      { type: 'rect', x: 42, y: 40, width: 16, height: 34, rx: 6, fill: ISO_COLORS.ink },
      { type: 'rect', x: 46, y: 31, width: 8, height: 10, fill: ISO_COLORS.ink },
      { type: 'line', x1: 42, y1: 31, x2: 58, y2: 31, stroke: ISO_COLORS.ink, strokeWidth: 5 },
    ],
  },
  {
    kind: 'toxic',
    isoCode: 'W016',
    labelRo: 'Substanțe toxice',
    labelEn: 'Toxic material',
    shortRo: 'Toxic',
    category: 'utilities_hazards',
    searchTerms: ['toxic', 'otrava', 'chimic', 'w016'],
    svgPrimitives: [
      W_TRIANGLE,
      { type: 'circle', cx: 50, cy: 52, r: 12, fill: ISO_COLORS.ink },
      { type: 'circle', cx: 45, cy: 50, r: 3, fill: ISO_COLORS.yellow },
      { type: 'circle', cx: 55, cy: 50, r: 3, fill: ISO_COLORS.yellow },
      {
        type: 'line',
        x1: 34,
        y1: 74,
        x2: 66,
        y2: 64,
        stroke: ISO_COLORS.ink,
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
      {
        type: 'line',
        x1: 34,
        y1: 64,
        x2: 66,
        y2: 74,
        stroke: ISO_COLORS.ink,
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
    ],
  },
  {
    kind: 'corrosive',
    isoCode: 'W023',
    labelRo: 'Substanțe corozive',
    labelEn: 'Corrosive substance',
    shortRo: 'Coroziv',
    category: 'utilities_hazards',
    searchTerms: ['coroziv', 'acid', 'baza', 'chimic', 'w023'],
    svgPrimitives: [
      W_TRIANGLE,
      {
        type: 'line',
        x1: 34,
        y1: 42,
        x2: 46,
        y2: 52,
        stroke: ISO_COLORS.ink,
        strokeWidth: 6,
        strokeLinecap: 'round',
      },
      {
        type: 'line',
        x1: 66,
        y1: 42,
        x2: 54,
        y2: 52,
        stroke: ISO_COLORS.ink,
        strokeWidth: 6,
        strokeLinecap: 'round',
      },
      { type: 'circle', cx: 43, cy: 62, r: 3.5, fill: ISO_COLORS.ink },
      { type: 'circle', cx: 57, cy: 62, r: 3.5, fill: ISO_COLORS.ink },
      { type: 'rect', x: 30, y: 70, width: 40, height: 7, rx: 2, fill: ISO_COLORS.ink },
    ],
  },
  {
    kind: 'radioactive',
    isoCode: 'W003',
    labelRo: 'Materiale radioactive',
    labelEn: 'Radioactive material',
    shortRo: 'Radioactiv',
    category: 'utilities_hazards',
    searchTerms: ['radioactiv', 'radiatii', 'w003'],
    svgPrimitives: [
      W_TRIANGLE,
      { type: 'circle', cx: 50, cy: 59, r: 5, fill: ISO_COLORS.ink },
      {
        type: 'polygon',
        points: [
          [50, 52],
          [40, 36],
          [60, 36],
        ],
        fill: ISO_COLORS.ink,
      },
      {
        type: 'polygon',
        points: [
          [44, 62],
          [28, 66],
          [36, 77],
        ],
        fill: ISO_COLORS.ink,
      },
      {
        type: 'polygon',
        points: [
          [56, 62],
          [72, 66],
          [64, 77],
        ],
        fill: ISO_COLORS.ink,
      },
    ],
  },
];

export const SYMBOL_BY_KIND: Record<EvacuationSymbolKind, SymbolDefinition> = Object.fromEntries(
  SYMBOL_DEFINITIONS.map((def) => [def.kind, def])
) as Record<EvacuationSymbolKind, SymbolDefinition>;

export interface RoomStyle {
  kind: EvacuationRoomKind;
  labelRo: string;
  shortRo: string;
  fill: string;
  stroke: string;
  defaultW: number;
  defaultH: number;
  searchTerms: readonly string[];
}

export const ROOM_STYLES: Record<EvacuationRoomKind, RoomStyle> = {
  office: {
    kind: 'office',
    labelRo: 'Cameră / Birou',
    shortRo: 'Cameră / Birou',
    fill: '#ffffff',
    stroke: '#1f2937',
    defaultW: 180,
    defaultH: 140,
    searchTerms: ['camera', 'birou', 'incapere', 'sala'],
  },
  hallway: {
    kind: 'hallway',
    labelRo: 'Hol / Coridor',
    shortRo: 'Hol / Coridor',
    fill: '#f3f5f2',
    stroke: '#1f2937',
    defaultW: 280,
    defaultH: 80,
    searchTerms: ['hol', 'coridor', 'circulatie'],
  },
  stairs: {
    kind: 'stairs',
    labelRo: 'Casă de scări',
    shortRo: 'Scări drepte',
    fill: '#eef2f6',
    stroke: '#1f2937',
    defaultW: 160,
    defaultH: 140,
    searchTerms: ['scari', 'casa de scari', 'etaj'],
  },
  spiral_stairs: {
    kind: 'spiral_stairs',
    labelRo: 'Scară spirală',
    shortRo: 'Scară spirală',
    fill: '#eef2f6',
    stroke: '#1f2937',
    defaultW: 120,
    defaultH: 120,
    searchTerms: ['scara', 'spirala', 'elicoidala'],
  },
  lift: {
    kind: 'lift',
    labelRo: 'Lift',
    shortRo: 'Lift',
    fill: '#fef2f2',
    stroke: '#991b1b',
    defaultW: 100,
    defaultH: 120,
    searchTerms: ['lift', 'ascensor'],
  },
  wc: {
    kind: 'wc',
    labelRo: 'Grup sanitar',
    shortRo: 'Grup sanitar',
    fill: '#f8fafc',
    stroke: '#1f2937',
    defaultW: 120,
    defaultH: 120,
    searchTerms: ['wc', 'toaleta', 'baie', 'grup sanitar'],
  },
  storage: {
    kind: 'storage',
    labelRo: 'Depozit / Tehnic',
    shortRo: 'Depozit / Tehnic',
    fill: '#faf7f0',
    stroke: '#1f2937',
    defaultW: 160,
    defaultH: 120,
    searchTerms: ['depozit', 'tehnic', 'magazie', 'centrala'],
  },
  terrace_refuge: {
    kind: 'terrace_refuge',
    labelRo: 'Terasă / Refugiu',
    shortRo: 'Terasă refugiu',
    fill: '#ecfdf3',
    stroke: '#007a45',
    defaultW: 180,
    defaultH: 100,
    searchTerms: ['terasa', 'refugiu', 'balcon'],
  },
  exterior_stairs: {
    kind: 'exterior_stairs',
    labelRo: 'Scară exterioară',
    shortRo: 'Scară ext.',
    fill: '#ecfdf3',
    stroke: '#007a45',
    defaultW: 140,
    defaultH: 120,
    searchTerms: ['scara', 'exterioara', 'metalica', 'evacuare'],
  },
  exterior: {
    kind: 'exterior',
    labelRo: 'Exterior / Curte',
    shortRo: 'Exterior / Curte',
    fill: '#f0fdf4',
    stroke: '#007a45',
    defaultW: 220,
    defaultH: 120,
    searchTerms: ['exterior', 'curte', 'parcare', 'strada'],
  },
};

export interface OpeningStyle {
  kind: EvacuationOpeningKind;
  labelRo: string;
  shortRo: string;
  defaultWidth: number;
  searchTerms: readonly string[];
}

export const OPENING_STYLES: Record<EvacuationOpeningKind, OpeningStyle> = {
  single: {
    kind: 'single',
    labelRo: 'Ușă simplă (batantă)',
    shortRo: 'Ușă simplă',
    defaultWidth: 44,
    searchTerms: ['usa', 'simpla', 'batanta'],
  },
  double: {
    kind: 'double',
    labelRo: 'Ușă dublă (2 canate)',
    shortRo: 'Ușă dublă',
    defaultWidth: 76,
    searchTerms: ['usa', 'dubla', 'canate'],
  },
  sliding: {
    kind: 'sliding',
    labelRo: 'Ușă glisantă',
    shortRo: 'Ușă glisantă',
    defaultWidth: 64,
    searchTerms: ['usa', 'glisanta', 'culisanta'],
  },
  fire_rated: {
    kind: 'fire_rated',
    labelRo: 'Ușă rezistentă la foc (EI)',
    shortRo: 'Ușă EI foc',
    defaultWidth: 52,
    searchTerms: ['usa', 'antifoc', 'rezistenta', 'foc', 'ei'],
  },
  garage: {
    kind: 'garage',
    labelRo: 'Poartă garaj / industrială',
    shortRo: 'Poartă garaj',
    defaultWidth: 120,
    searchTerms: ['poarta', 'garaj', 'industriala', 'hala'],
  },
  window: {
    kind: 'window',
    labelRo: 'Fereastră',
    shortRo: 'Fereastră',
    defaultWidth: 64,
    searchTerms: ['fereastra', 'geam', 'vitrine'],
  },
  revolving: {
    kind: 'revolving',
    labelRo: 'Ușă rotativă',
    shortRo: 'Ușă rotativă',
    defaultWidth: 64,
    searchTerms: ['usa', 'rotativa', 'turnichet'],
  },
};

export const LEGEND_NON_SYMBOL_PRIMITIVES: Record<
  'posting_point' | 'route_primary' | 'route_secondary' | 'door_exit' | 'stairs' | 'terrace_refuge',
  readonly VectorPrimitive[]
> = {
  posting_point: [
    {
      type: 'circle',
      cx: 50,
      cy: 50,
      r: 44,
      fill: ISO_COLORS.white,
    },
    {
      type: 'circle',
      cx: 50,
      cy: 50,
      r: 38,
      fill: ISO_COLORS.blue,
    },
    { type: 'circle', cx: 50, cy: 50, r: 14, fill: ISO_COLORS.white },
  ],
  route_primary: [
    {
      type: 'line',
      x1: 8,
      y1: 50,
      x2: 68,
      y2: 50,
      stroke: ISO_COLORS.green,
      strokeWidth: 13,
      strokeLinecap: 'round',
    },
    {
      type: 'polygon',
      points: [
        [94, 50],
        [62, 28],
        [62, 72],
      ],
      fill: ISO_COLORS.green,
    },
  ],
  route_secondary: [
    {
      type: 'line',
      x1: 8,
      y1: 50,
      x2: 66,
      y2: 50,
      stroke: ISO_COLORS.green,
      strokeWidth: 11,
      strokeDasharray: [16, 12],
    },
    {
      type: 'polygon',
      points: [
        [94, 50],
        [62, 30],
        [62, 70],
      ],
      fill: ISO_COLORS.green,
    },
  ],
  door_exit: [
    { type: 'line', x1: 6, y1: 78, x2: 24, y2: 78, stroke: ISO_COLORS.ink, strokeWidth: 8 },
    { type: 'line', x1: 76, y1: 78, x2: 94, y2: 78, stroke: ISO_COLORS.ink, strokeWidth: 8 },
    {
      type: 'path',
      d: 'M24 78 L24 26 A52 52 0 0 1 76 78 Z',
      fill: '#dcfce7',
    },
    {
      type: 'path',
      d: 'M24 26 A52 52 0 0 1 76 78',
      stroke: ISO_COLORS.green,
      strokeWidth: 5,
    },
    { type: 'rect', x: 24, y: 26, width: 9, height: 52, fill: ISO_COLORS.green },
    {
      type: 'line',
      x1: 24,
      y1: 78,
      x2: 76,
      y2: 78,
      stroke: ISO_COLORS.green,
      strokeWidth: 6,
      strokeDasharray: [10, 7],
    },
  ],
  stairs: [
    {
      type: 'rect',
      x: 10,
      y: 8,
      width: 80,
      height: 84,
      fill: '#f1f5f9',
      stroke: ISO_COLORS.ink,
      strokeWidth: 6,
    },
    { type: 'line', x1: 13, y1: 74, x2: 87, y2: 74, stroke: '#64748b', strokeWidth: 4.5 },
    { type: 'line', x1: 13, y1: 58, x2: 87, y2: 58, stroke: '#64748b', strokeWidth: 4.5 },
    { type: 'line', x1: 13, y1: 42, x2: 87, y2: 42, stroke: '#64748b', strokeWidth: 4.5 },
    { type: 'line', x1: 42, y1: 26, x2: 87, y2: 26, stroke: '#64748b', strokeWidth: 4.5 },
    { type: 'line', x1: 13, y1: 36, x2: 87, y2: 18, stroke: ISO_COLORS.ink, strokeWidth: 5.5 },
    { type: 'line', x1: 50, y1: 80, x2: 50, y2: 34, stroke: ISO_COLORS.ink, strokeWidth: 5.5 },
    {
      type: 'circle',
      cx: 50,
      cy: 80,
      r: 7,
      fill: ISO_COLORS.white,
      stroke: ISO_COLORS.ink,
      strokeWidth: 5,
    },
    {
      type: 'polygon',
      points: [
        [50, 22],
        [36, 40],
        [64, 40],
      ],
      fill: ISO_COLORS.ink,
    },
  ],
  terrace_refuge: [
    {
      type: 'rect',
      x: 8,
      y: 8,
      width: 84,
      height: 84,
      fill: '#ecfdf3',
      stroke: ISO_COLORS.green,
      strokeWidth: 6,
      strokeDasharray: [12, 8],
    },
    {
      type: 'text',
      x: 50,
      y: 59,
      text: 'REF',
      fontSize: 26,
      fontWeight: 'bold',
      fill: ISO_COLORS.green,
      anchor: 'middle',
    },
  ],
};

export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function matchesSearchQuery(
  query: string,
  candidates: readonly (string | undefined)[]
): boolean {
  const normalized = normalizeSearchText(query);
  if (!normalized) return true;
  return candidates.some(
    (candidate) => candidate && normalizeSearchText(candidate).includes(normalized)
  );
}
