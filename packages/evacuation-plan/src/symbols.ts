import { safetySigns } from './safety-signs';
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
  isoCode?: keyof typeof safetySigns;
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
  if (kind === 'interior_hydrants') return ['hydrant_interior', 'hose_reel'];
  return [installationKindToSymbolKind(kind)];
}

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

const TECH_LINE = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeWidth: number,
  stroke: string
): VectorPrimitive => ({
  type: 'line',
  x1,
  y1,
  x2,
  y2,
  stroke,
  strokeWidth,
  strokeLinecap: 'round',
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
    svgPrimitives: safetySigns.F001,
  },
  {
    kind: 'hose_reel',
    isoCode: 'F002',
    labelRo: 'Furtun pe tambur',
    labelEn: 'Fire hose reel',
    shortRo: 'Furtun pe tambur',
    category: 'fire_defence',
    searchTerms: ['hidrant', 'interior', 'furtun', 'tambur', 'f002'],
    svgPrimitives: safetySigns.F002,
  },
  {
    kind: 'hydrant_interior',
    labelRo: 'Hidrant interior',
    labelEn: 'Indoor hydrant',
    shortRo: 'Hidrant int.',
    category: 'fire_defence',
    defaultLabel: 'H1',
    searchTerms: ['hidrant', 'interior', 'apa'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.red),
      {
        type: 'path',
        d: 'M23 20 H37 V43 H63 V20 H77 V80 H63 V57 H37 V80 H23 Z',
        fill: ISO_COLORS.red,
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
    svgPrimitives: safetySigns.F005,
  },
  {
    kind: 'fire_blanket',
    isoCode: 'F016',
    labelRo: 'Pătură antifoc',
    labelEn: 'Fire blanket',
    shortRo: 'Pătură antifoc',
    category: 'fire_defence',
    searchTerms: ['patura', 'antifoc', 'f016', 'bucatarie'],
    svgPrimitives: safetySigns.F016,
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
    svgPrimitives: safetySigns.F009,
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
      TECH_BG(ISO_COLORS.red),
      {
        type: 'rect',
        x: 18,
        y: 22,
        width: 64,
        height: 60,
        rx: 5,
        fill: ISO_COLORS.white,
        stroke: ISO_COLORS.red,
        strokeWidth: 6,
      },
      { type: 'rect', x: 27, y: 29, width: 46, height: 16, rx: 2, fill: ISO_COLORS.red },
      { type: 'circle', cx: 33, cy: 57, r: 5, fill: ISO_COLORS.red },
      { type: 'circle', cx: 50, cy: 57, r: 5, fill: ISO_COLORS.red },
      { type: 'circle', cx: 67, cy: 57, r: 5, fill: ISO_COLORS.red },
      { type: 'rect', x: 27, y: 66, width: 46, height: 6, rx: 2, fill: ISO_COLORS.red },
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
    svgPrimitives: safetySigns.F004,
  },
  {
    kind: 'sand_box',
    labelRo: 'Ladă cu nisip',
    labelEn: 'Fire sand box',
    shortRo: 'Ladă nisip',
    category: 'fire_defence',
    searchTerms: ['lada', 'nisip', 'lopata', 'stingere'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.red),
      TECH_LINE(66, 14, 52, 50, 6, ISO_COLORS.ink),
      TECH_LINE(60, 12, 74, 17, 6, ISO_COLORS.ink),
      {
        type: 'path',
        d: 'M20 54 C26 36 44 34 52 42 C60 34 76 38 80 54 Z',
        fill: '#d9a441',
      },
      {
        type: 'polygon',
        points: [
          [14, 52],
          [86, 52],
          [78, 86],
          [22, 86],
        ],
        fill: ISO_COLORS.red,
      },
      TECH_LINE(30, 64, 70, 64, 5, ISO_COLORS.white),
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
      { type: 'rect', x: 45, y: 13, width: 10, height: 8, rx: 2, fill: ISO_COLORS.red },
      { type: 'path', d: 'M34 36 C34 22 66 22 66 36 Z', fill: ISO_COLORS.red },
      { type: 'rect', x: 31, y: 34, width: 38, height: 6, rx: 2, fill: ISO_COLORS.red },
      { type: 'rect', x: 37, y: 38, width: 26, height: 42, fill: ISO_COLORS.red },
      { type: 'rect', x: 21, y: 48, width: 18, height: 13, rx: 3, fill: ISO_COLORS.red },
      { type: 'rect', x: 61, y: 48, width: 18, height: 13, rx: 3, fill: ISO_COLORS.red },
      { type: 'circle', cx: 50, cy: 55, r: 5, fill: ISO_COLORS.white },
      { type: 'rect', x: 28, y: 78, width: 44, height: 9, rx: 2, fill: ISO_COLORS.red },
    ],
  },
  {
    kind: 'sprinkler_station',
    labelRo: 'Stație de control sprinklere',
    labelEn: 'Sprinkler control valve station',
    shortRo: 'Stație sprinkl.',
    category: 'fire_defence',
    searchTerms: ['sprinkler', 'sprinklere', 'stingere', 'automata', 'statie', 'control', 'supapa'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.red),
      TECH_LINE(16, 22, 84, 22, 6, ISO_COLORS.red),
      {
        type: 'polygon',
        points: [
          [21, 24],
          [33, 24],
          [27, 34],
        ],
        fill: ISO_COLORS.red,
      },
      {
        type: 'polygon',
        points: [
          [67, 24],
          [79, 24],
          [73, 34],
        ],
        fill: ISO_COLORS.red,
      },
      TECH_LINE(46, 22, 46, 84, 8, ISO_COLORS.red),
      {
        type: 'polygon',
        points: [
          [32, 50],
          [46, 62],
          [32, 74],
        ],
        fill: ISO_COLORS.red,
      },
      {
        type: 'polygon',
        points: [
          [60, 50],
          [46, 62],
          [60, 74],
        ],
        fill: ISO_COLORS.red,
      },
      TECH_LINE(52, 44, 62, 44, 5, ISO_COLORS.red),
      {
        type: 'circle',
        cx: 72,
        cy: 44,
        r: 10,
        fill: ISO_COLORS.white,
        stroke: ISO_COLORS.red,
        strokeWidth: 5,
      },
      TECH_LINE(72, 44, 77, 39, 3.5, ISO_COLORS.ink),
    ],
  },
  {
    kind: 'smoke_exhaust',
    labelRo: 'Instalație de desfumare',
    labelEn: 'Smoke and heat exhaust system',
    shortRo: 'Desfumare',
    category: 'fire_defence',
    searchTerms: ['desfumare', 'fum', 'trapa', 'gaze', 'fierbinti', 'evacuare'],
    svgPrimitives: [
      TECH_BG('#c2410c'),
      TECH_LINE(12, 54, 36, 54, 7, ISO_COLORS.ink),
      TECH_LINE(64, 54, 88, 54, 7, ISO_COLORS.ink),
      TECH_LINE(64, 54, 80, 30, 7, ISO_COLORS.ink),
      {
        type: 'path',
        d: 'M42 86 C34 76 50 70 43 60 C37 51 51 44 46 32',
        stroke: '#64748b',
        strokeWidth: 7,
        strokeLinecap: 'round',
      },
      {
        type: 'path',
        d: 'M58 86 C50 76 66 70 59 60 C53 51 67 44 62 32',
        stroke: '#64748b',
        strokeWidth: 7,
        strokeLinecap: 'round',
      },
      {
        type: 'polygon',
        points: [
          [44, 14],
          [54, 26],
          [36, 28],
        ],
        fill: '#64748b',
      },
      {
        type: 'polygon',
        points: [
          [62, 14],
          [70, 27],
          [52, 26],
        ],
        fill: '#64748b',
      },
    ],
  },
  {
    kind: 'dry_riser',
    labelRo: 'Racord coloană uscată',
    labelEn: 'Dry riser inlet',
    shortRo: 'Col. uscată',
    category: 'fire_defence',
    defaultLabel: 'CU',
    searchTerms: ['coloana', 'uscata', 'cu', 'racord', 'pompieri'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.red),
      TECH_LINE(50, 14, 50, 54, 9, ISO_COLORS.red),
      TECH_LINE(50, 54, 30, 68, 8, ISO_COLORS.red),
      TECH_LINE(50, 54, 70, 68, 8, ISO_COLORS.red),
      {
        type: 'circle',
        cx: 28,
        cy: 74,
        r: 12,
        fill: ISO_COLORS.white,
        stroke: ISO_COLORS.red,
        strokeWidth: 6,
      },
      {
        type: 'circle',
        cx: 72,
        cy: 74,
        r: 12,
        fill: ISO_COLORS.white,
        stroke: ISO_COLORS.red,
        strokeWidth: 6,
      },
      { type: 'circle', cx: 28, cy: 74, r: 4, fill: ISO_COLORS.red },
      { type: 'circle', cx: 72, cy: 74, r: 4, fill: ISO_COLORS.red },
    ],
  },
  {
    kind: 'gas_detection',
    labelRo: 'Instalație de detectare a gazelor',
    labelEn: 'Gas detection system',
    shortRo: 'Det. gaze',
    category: 'fire_defence',
    defaultLabel: 'GAZ',
    searchTerms: ['detector', 'gaze', 'detectare', 'electrovana', 'metan'],
    svgPrimitives: [
      TECH_BG('#b45309'),
      TECH_LINE(14, 18, 86, 18, 5, ISO_COLORS.ink),
      {
        type: 'path',
        d: 'M28 20 L72 20 L66 40 C62 46 38 46 34 40 Z',
        fill: '#b45309',
      },
      { type: 'circle', cx: 50, cy: 32, r: 4.5, fill: ISO_COLORS.white },
      {
        type: 'path',
        d: 'M24 86 C18 78 30 74 24 66 C20 60 26 56 28 54',
        stroke: '#b45309',
        strokeWidth: 6,
        strokeLinecap: 'round',
      },
      {
        type: 'path',
        d: 'M50 88 C44 80 56 76 50 68 C46 62 52 58 54 56',
        stroke: '#b45309',
        strokeWidth: 6,
        strokeLinecap: 'round',
      },
      {
        type: 'path',
        d: 'M76 86 C70 78 82 74 76 66 C72 60 78 56 80 54',
        stroke: '#b45309',
        strokeWidth: 6,
        strokeLinecap: 'round',
      },
    ],
  },
  {
    kind: 'emergency_lighting',
    labelRo: 'Iluminat de siguranță',
    labelEn: 'Emergency lighting',
    shortRo: 'Iluminat sig.',
    category: 'fire_defence',
    searchTerms: ['iluminat', 'siguranta', 'lampa', 'emergenta', 'corp'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.green),
      { type: 'rect', x: 18, y: 24, width: 64, height: 20, rx: 5, fill: ISO_COLORS.green },
      { type: 'rect', x: 26, y: 44, width: 48, height: 7, fill: '#86efac' },
      TECH_LINE(30, 60, 22, 80, 6, ISO_COLORS.green),
      TECH_LINE(50, 60, 50, 84, 6, ISO_COLORS.green),
      TECH_LINE(70, 60, 78, 80, 6, ISO_COLORS.green),
    ],
  },
  {
    kind: 'lightning_protection',
    labelRo: 'Paratrăsnet și priză de pământ',
    labelEn: 'Lightning protection and earthing',
    shortRo: 'Paratrăsnet',
    category: 'fire_defence',
    searchTerms: ['paratrasnet', 'trasnet', 'impamantare', 'priza', 'pamant'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.slate),
      {
        type: 'polygon',
        points: [
          [26, 14],
          [16, 34],
          [24, 34],
          [19, 48],
          [36, 28],
          [28, 28],
          [33, 14],
        ],
        fill: ISO_COLORS.red,
      },
      TECH_LINE(58, 16, 58, 38, 5, ISO_COLORS.ink),
      {
        type: 'polygon',
        points: [
          [58, 34],
          [84, 52],
          [32, 52],
        ],
        fill: '#e2e8f0',
      },
      TECH_LINE(32, 52, 58, 34, 5, ISO_COLORS.ink),
      TECH_LINE(58, 34, 84, 52, 5, ISO_COLORS.ink),
      TECH_LINE(32, 52, 84, 52, 5, ISO_COLORS.ink),
      {
        type: 'rect',
        x: 38,
        y: 52,
        width: 40,
        height: 16,
        fill: '#e2e8f0',
        stroke: ISO_COLORS.ink,
        strokeWidth: 5,
      },
      TECH_LINE(58, 68, 58, 74, 5, ISO_COLORS.ink),
      TECH_LINE(45, 74, 71, 74, 5, ISO_COLORS.ink),
      TECH_LINE(50, 80, 66, 80, 5, ISO_COLORS.ink),
      TECH_LINE(55, 86, 61, 86, 5, ISO_COLORS.ink),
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
      TECH_BG(ISO_COLORS.red),
      {
        type: 'path',
        d: 'M38 36 L38 28 C38 22 42 20 46 20 L54 20 C58 20 62 22 62 28 L62 36',
        stroke: ISO_COLORS.red,
        strokeWidth: 6,
        strokeLinecap: 'round',
      },
      { type: 'rect', x: 16, y: 34, width: 68, height: 48, rx: 5, fill: ISO_COLORS.red },
      { type: 'circle', cx: 34, cy: 58, r: 5.5, fill: ISO_COLORS.white },
      { type: 'circle', cx: 50, cy: 58, r: 5.5, fill: ISO_COLORS.white },
      { type: 'circle', cx: 66, cy: 58, r: 5.5, fill: ISO_COLORS.white },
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
      TECH_LINE(14, 58, 86, 58, 8, ISO_COLORS.red),
      TECH_LINE(50, 58, 50, 88, 8, ISO_COLORS.red),
      { type: 'rect', x: 38, y: 46, width: 24, height: 24, rx: 3, fill: ISO_COLORS.red },
      { type: 'circle', cx: 32, cy: 28, r: 5.5, fill: ISO_COLORS.red },
      { type: 'circle', cx: 50, cy: 28, r: 5.5, fill: ISO_COLORS.red },
      { type: 'circle', cx: 68, cy: 28, r: 5.5, fill: ISO_COLORS.red },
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
    svgPrimitives: safetySigns.E001,
  },
  {
    kind: 'exit_sign_right',
    isoCode: 'E002',
    labelRo: 'Ieșire de urgență (dreapta)',
    labelEn: 'Emergency exit (right)',
    shortRo: 'Ieșire →',
    category: 'first_aid_evacuation',
    searchTerms: ['iesire', 'urgenta', 'dreapta', 'e002', 'evacuare'],
    svgPrimitives: safetySigns.E002,
  },
  {
    kind: 'assembly_point',
    isoCode: 'E007',
    labelRo: 'Punct de adunare',
    labelEn: 'Evacuation assembly point',
    shortRo: 'Adunare',
    category: 'first_aid_evacuation',
    searchTerms: ['adunare', 'punct', 'loc', 'e007', 'evacuare'],
    svgPrimitives: safetySigns.E007,
  },
  {
    kind: 'first_aid',
    isoCode: 'E003',
    labelRo: 'Trusă de prim ajutor',
    labelEn: 'First aid',
    shortRo: 'Prim ajutor',
    category: 'first_aid_evacuation',
    searchTerms: ['prim', 'ajutor', 'trusa', 'medical', 'e003'],
    svgPrimitives: safetySigns.E003,
  },
  {
    kind: 'aed',
    isoCode: 'E010',
    labelRo: 'Defibrilator (AED)',
    labelEn: 'Automated external defibrillator',
    shortRo: 'Defibrilator',
    category: 'first_aid_evacuation',
    searchTerms: ['defibrilator', 'aed', 'inima', 'e010'],
    svgPrimitives: safetySigns.E010,
  },
  {
    kind: 'eyewash',
    isoCode: 'E011',
    labelRo: 'Spălător ocular',
    labelEn: 'Eyewash station',
    shortRo: 'Spălător ochi',
    category: 'first_aid_evacuation',
    searchTerms: ['spalator', 'ocular', 'ochi', 'e011'],
    svgPrimitives: safetySigns.E011,
  },
  {
    kind: 'safety_shower',
    isoCode: 'E012',
    labelRo: 'Duș de siguranță',
    labelEn: 'Safety shower',
    shortRo: 'Duș siguranță',
    category: 'first_aid_evacuation',
    searchTerms: ['dus', 'siguranta', 'chimic', 'e012'],
    svgPrimitives: safetySigns.E012,
  },
  {
    kind: 'stretcher',
    isoCode: 'E013',
    labelRo: 'Targă de evacuare',
    labelEn: 'Stretcher',
    shortRo: 'Targă',
    category: 'first_aid_evacuation',
    searchTerms: ['targa', 'brancarda', 'e013', 'prim ajutor'],
    svgPrimitives: safetySigns.E013,
  },
  {
    kind: 'evacuation_chair',
    isoCode: 'E060',
    labelRo: 'Scaun de evacuare (dizabilități)',
    labelEn: 'Evacuation chair',
    shortRo: 'Scaun evac.',
    category: 'first_aid_evacuation',
    searchTerms: ['scaun', 'dizabilitati', 'refugiu', 'e060', 'evacuare'],
    svgPrimitives: safetySigns.E060,
  },
  {
    kind: 'electricity_warning',
    isoCode: 'W012',
    labelRo: 'Pericol electric',
    labelEn: 'Electrical hazard',
    shortRo: 'Pericol electric',
    category: 'utilities_hazards',
    searchTerms: ['electricitate', 'electric', 'tensiune', 'curent', 'w012'],
    svgPrimitives: safetySigns.W012,
  },
  {
    kind: 'electrical_panel',
    labelRo: 'Tablou electric general',
    labelEn: 'Main electrical panel',
    shortRo: 'Tablou elec.',
    category: 'utilities_hazards',
    defaultLabel: 'TEG',
    searchTerms: ['tablou', 'electric', 'teg', 'curent'],
    svgPrimitives: [
      TECH_BG(),
      { type: 'rect', x: 19, y: 20, width: 62, height: 23, rx: 2, fill: ISO_COLORS.ink },
      { type: 'rect', x: 19, y: 54, width: 62, height: 23, rx: 2, fill: ISO_COLORS.ink },
      {
        type: 'path',
        d: 'M31 27 V36 M50 27 V36 M69 27 V36 M31 61 V70 M50 61 V70 M69 61 V70',
        stroke: ISO_COLORS.white,
        strokeWidth: 8,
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
      TECH_LINE(16, 64, 84, 64, 9, ISO_COLORS.ink),
      {
        type: 'circle',
        cx: 50,
        cy: 64,
        r: 15,
        fill: ISO_COLORS.yellow,
        stroke: ISO_COLORS.ink,
        strokeWidth: 5,
      },
      TECH_LINE(50, 48, 50, 34, 6, ISO_COLORS.ink),
      TECH_LINE(44, 28, 78, 28, 14, ISO_COLORS.ink),
      TECH_LINE(44, 28, 78, 28, 7, ISO_COLORS.yellow),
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
      TECH_LINE(16, 68, 84, 68, 9, ISO_COLORS.blue),
      {
        type: 'polygon',
        points: [
          [32, 56],
          [50, 68],
          [32, 80],
        ],
        fill: '#93c5fd',
        stroke: ISO_COLORS.blue,
        strokeWidth: 5,
      },
      {
        type: 'polygon',
        points: [
          [68, 56],
          [50, 68],
          [68, 80],
        ],
        fill: '#93c5fd',
        stroke: ISO_COLORS.blue,
        strokeWidth: 5,
      },
      TECH_LINE(50, 68, 50, 40, 6, ISO_COLORS.blue),
      {
        type: 'circle',
        cx: 50,
        cy: 28,
        r: 14,
        fill: ISO_COLORS.white,
        stroke: ISO_COLORS.blue,
        strokeWidth: 6,
      },
      TECH_LINE(40, 28, 60, 28, 4.5, ISO_COLORS.blue),
      TECH_LINE(50, 18, 50, 38, 4.5, ISO_COLORS.blue),
    ],
  },
  {
    kind: 'emergency_stop',
    isoCode: 'E020',
    labelRo: 'Buton de oprire de urgență',
    labelEn: 'Emergency stop button',
    shortRo: 'Oprire urg.',
    category: 'utilities_hazards',
    searchTerms: ['oprire', 'urgenta', 'buton', 'stop', 'avarie', 'e020'],
    svgPrimitives: safetySigns.E020,
  },
  {
    kind: 'no_lift',
    isoCode: 'P020',
    labelRo: 'Nu folosiți liftul în caz de incendiu',
    labelEn: 'Do not use lift in the event of fire',
    shortRo: 'Fără lift',
    category: 'utilities_hazards',
    searchTerms: ['lift', 'ascensor', 'interzis', 'p020'],
    svgPrimitives: safetySigns.P020,
  },
  {
    kind: 'smoking_area',
    labelRo: 'Loc amenajat pentru fumat',
    labelEn: 'Designated smoking area',
    shortRo: 'Loc fumat',
    category: 'utilities_hazards',
    searchTerms: ['fumat', 'tigara', 'loc', 'amenajat', 'scrumiera'],
    svgPrimitives: [
      TECH_BG(ISO_COLORS.slate),
      {
        type: 'path',
        d: 'M23 42 C17 34 29 30 23 22',
        stroke: '#64748b',
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
      {
        type: 'path',
        d: 'M35 42 C29 34 41 30 35 20',
        stroke: '#64748b',
        strokeWidth: 5,
        strokeLinecap: 'round',
      },
      {
        type: 'rect',
        x: 22,
        y: 48,
        width: 50,
        height: 11,
        fill: ISO_COLORS.white,
        stroke: ISO_COLORS.ink,
        strokeWidth: 3.5,
      },
      {
        type: 'rect',
        x: 60,
        y: 48,
        width: 12,
        height: 11,
        fill: '#f59e0b',
        stroke: ISO_COLORS.ink,
        strokeWidth: 3.5,
      },
      { type: 'rect', x: 18, y: 48, width: 6, height: 11, fill: ISO_COLORS.red },
      { type: 'path', d: 'M12 62 L88 62 L80 84 L20 84 Z', fill: ISO_COLORS.slate },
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
    svgPrimitives: safetySigns.W021,
  },
  {
    kind: 'pressurized_gas',
    isoCode: 'W029',
    labelRo: 'Recipiente sub presiune',
    labelEn: 'Pressurized cylinder',
    shortRo: 'Presiune',
    category: 'utilities_hazards',
    searchTerms: ['presiune', 'butelie', 'gaz', 'recipient', 'w029'],
    svgPrimitives: safetySigns.W029,
  },
  {
    kind: 'toxic',
    isoCode: 'W016',
    labelRo: 'Substanțe toxice',
    labelEn: 'Toxic material',
    shortRo: 'Toxic',
    category: 'utilities_hazards',
    searchTerms: ['toxic', 'otrava', 'chimic', 'w016'],
    svgPrimitives: safetySigns.W016,
  },
  {
    kind: 'corrosive',
    isoCode: 'W023',
    labelRo: 'Substanțe corozive',
    labelEn: 'Corrosive substance',
    shortRo: 'Coroziv',
    category: 'utilities_hazards',
    searchTerms: ['coroziv', 'acid', 'baza', 'chimic', 'w023'],
    svgPrimitives: safetySigns.W023,
  },
  {
    kind: 'radioactive',
    isoCode: 'W003',
    labelRo: 'Materiale radioactive',
    labelEn: 'Radioactive material',
    shortRo: 'Radioactiv',
    category: 'utilities_hazards',
    searchTerms: ['radioactiv', 'radiatii', 'w003'],
    svgPrimitives: safetySigns.W003,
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
