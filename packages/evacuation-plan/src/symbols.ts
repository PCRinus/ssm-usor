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

function technicalMark(color: string, d: string, ...details: VectorPrimitive[]): VectorPrimitive[] {
  return [
    {
      type: 'rect',
      x: 4,
      y: 4,
      width: 92,
      height: 92,
      rx: 5,
      fill: ISO_COLORS.white,
      stroke: color,
      strokeWidth: 6,
    },
    { type: 'path', d, fill: color },
    ...details,
  ];
}

const { red, blue, ink, white, yellow } = ISO_COLORS;

const valveBody = 'M11 53H21V39L50 55L79 39V53H89V64H79V78L50 62L21 78V64H11Z';
const hydrant = 'M30 27H41V44H59V27H70V73H59V55H41V73H30Z';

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
    svgPrimitives: technicalMark(
      blue,
      hydrant,
      { type: 'circle', cx: 50, cy: 50, r: 34, stroke: blue, strokeWidth: 7 },
      { type: 'path', d: 'M7 46H17V54H7Z M83 46H93V54H83Z', fill: blue }
    ),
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
    shortRo: 'Centrală incendiu',
    category: 'fire_defence',
    searchTerms: ['centrala', 'detectare', 'semnalizare', 'incendiu', 'cdi', 'alarma'],
    svgPrimitives: technicalMark(
      red,
      'M14 19H86V81H14Z',
      { type: 'path', fill: white, d: 'M22 27H78V46H22Z M22 55H51V62H22Z M22 67H51V74H22Z' },
      { type: 'circle', cx: 68, cy: 64, r: 9, fill: white }
    ),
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
    svgPrimitives: technicalMark(
      red,
      'M11 45H89L81 83H19Z M16 39L39 21C46 16 54 16 61 21L84 39Z',
      { type: 'path', d: 'M24 54H76L72 74H28Z', fill: white },
      { type: 'path', fill: red, d: 'M36 68L46 58H54L64 68Z' }
    ),
  },
  {
    kind: 'hydrant_exterior',
    labelRo: 'Hidrant exterior',
    labelEn: 'Exterior fire hydrant',
    shortRo: 'Hidrant ext.',
    category: 'fire_defence',
    defaultLabel: 'HE',
    searchTerms: ['hidrant', 'exterior', 'he', 'apa', 'pompieri'],
    svgPrimitives: technicalMark(
      blue,
      'M19 36V29H28C29 20 38 14 46 14H54C62 14 71 20 72 29H81V36Z M30 41H70V76H76V86H24V76H30Z M12 46H24V68H12Z M76 46H88V68H76Z',
      { type: 'circle', cx: 50, cy: 58, r: 12, fill: white },
      { type: 'circle', cx: 50, cy: 58, r: 6, fill: blue }
    ),
  },
  {
    kind: 'sprinkler_station',
    labelRo: 'Stație de control sprinklere',
    labelEn: 'Sprinkler control valve station',
    shortRo: 'Stație sprinkl.',
    category: 'fire_defence',
    searchTerms: ['sprinkler', 'sprinklere', 'stingere', 'automata', 'statie', 'control', 'supapa'],
    svgPrimitives: technicalMark(
      blue,
      'M12 20H26V12L50 23L74 12V20H88V29H74V37L55 29V43H66V51H34V43H45V29L26 37V29H12Z M14 76L36 54L42 61L20 83Z M46 58H54V86H46Z M58 61L64 54L86 76L80 83Z'
    ),
  },
  {
    kind: 'smoke_exhaust',
    labelRo: 'Instalație de desfumare',
    labelEn: 'Smoke and heat exhaust system',
    shortRo: 'Desfumare',
    category: 'fire_defence',
    searchTerms: ['desfumare', 'fum', 'trapa', 'gaze', 'fierbinti', 'evacuare'],
    svgPrimitives: technicalMark(
      red,
      'M12 80V43L34 16H66L88 43V80H80V46L62 24H38L20 46V80Z M30 78V56H23L35 40L47 56H39V78Z M61 78V56H53L65 40L77 56H70V78Z'
    ),
  },
  {
    kind: 'dry_riser',
    labelRo: 'Racord coloană uscată',
    labelEn: 'Dry riser inlet',
    shortRo: 'Coloană uscată',
    category: 'fire_defence',
    searchTerms: ['coloana', 'uscata', 'racord', 'pompieri'],
    svgPrimitives: [
      { type: 'rect', x: 2, y: 29, width: 96, height: 42, fill: ink },
      {
        type: 'text',
        x: 50,
        y: 48,
        text: 'COLOANĂ',
        fontSize: 17.8,
        fontWeight: 'bold',
        fill: white,
        anchor: 'middle',
      },
      {
        type: 'text',
        x: 50,
        y: 67,
        text: 'USCATĂ',
        fontSize: 17.8,
        fontWeight: 'bold',
        fill: white,
        anchor: 'middle',
      },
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
    svgPrimitives: technicalMark(
      ink,
      'M15 16H85V26H15Z M22 31H78L69 46H31Z',
      { type: 'rect', x: 34, y: 33, width: 32, height: 7, fill: yellow },
      { type: 'circle', cx: 28, cy: 62, r: 8, fill: ink },
      { type: 'circle', cx: 68, cy: 59, r: 6, fill: ink },
      { type: 'circle', cx: 51, cy: 74, r: 9, stroke: ink, strokeWidth: 6 }
    ),
  },
  {
    kind: 'emergency_lighting',
    labelRo: 'Iluminat de siguranță',
    labelEn: 'Emergency lighting',
    shortRo: 'Iluminat sig.',
    category: 'fire_defence',
    searchTerms: ['iluminat', 'siguranta', 'lampa', 'emergenta', 'corp'],
    svgPrimitives: technicalMark(
      ink,
      'M13 19H87V48H13Z M45 56H55V84H45Z M26 52L35 57L21 80L12 75Z M65 57L74 52L88 75L79 80Z',
      { type: 'rect', x: 21, y: 27, width: 58, height: 13, fill: white }
    ),
  },
  {
    kind: 'lightning_protection',
    labelRo: 'Paratrăsnet și priză de pământ',
    labelEn: 'Lightning protection and earthing',
    shortRo: 'Paratrăsnet',
    category: 'fire_defence',
    searchTerms: ['paratrasnet', 'trasnet', 'impamantare', 'priza', 'pamant'],
    svgPrimitives: technicalMark(
      ink,
      'M45 13H55V59H76V66H24V59H45Z M31 70H69V77H31Z M40 81H60V88H40Z M11 45L40 25V36L16 53Z M60 25L89 45L84 53L60 36Z'
    ),
  },
  {
    kind: 'equipment_other',
    labelRo: 'Alt mijloc de apărare',
    labelEn: 'Other fire-fighting equipment',
    shortRo: 'Alt mijloc',
    category: 'fire_defence',
    searchTerms: ['alt', 'mijloc', 'aparare', 'echipament'],
    svgPrimitives: technicalMark(red, 'M13 35H29V20H71V35H87V80H13Z', {
      type: 'path',
      fill: white,
      d: 'M38 28H62V35H38Z M24 53H35V64H24Z M45 53H56V64H45Z M66 53H77V64H66Z',
    }),
  },
  {
    kind: 'installation_other',
    labelRo: 'Altă instalație de apărare',
    labelEn: 'Other fire-safety installation',
    shortRo: 'Altă inst.',
    category: 'fire_defence',
    searchTerms: ['alta', 'instalatie', 'su', 'aparare'],
    svgPrimitives: technicalMark(
      ink,
      'M12 45H33V33H45V12H55V33H67V45H88V55H67V67H55V88H45V67H33V55H12Z',
      { type: 'circle', cx: 50, cy: 50, r: 9, fill: white }
    ),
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
    svgPrimitives: technicalMark(
      ink,
      'M12 46H30V55H12Z M70 46H88V55H70Z M26 47L62 19L68 27L32 55Z M14 72H86V80H14Z',
      { type: 'circle', cx: 29, cy: 50, r: 8, fill: ink },
      { type: 'circle', cx: 71, cy: 50, r: 8, fill: ink }
    ),
  },
  {
    kind: 'gas_valve',
    labelRo: 'Vană generală gaze',
    labelEn: 'Main gas shut-off valve',
    shortRo: 'Vană gaze',
    category: 'utilities_hazards',
    defaultLabel: 'GAZ',
    searchTerms: ['vana', 'robinet', 'gaze', 'oprire'],
    svgPrimitives: technicalMark(ink, valveBody + ' M45 22H55V55H45Z M34 16H83V33H34Z', {
      type: 'rect',
      x: 39,
      y: 21,
      width: 39,
      height: 7,
      fill: yellow,
    }),
  },
  {
    kind: 'water_valve',
    labelRo: 'Vană generală apă',
    labelEn: 'Main water shut-off valve',
    shortRo: 'Vană apă',
    category: 'utilities_hazards',
    defaultLabel: 'APĂ',
    searchTerms: ['vana', 'robinet', 'apa', 'oprire'],
    svgPrimitives: technicalMark(blue, valveBody + ' M46 34H54V56H46Z', {
      type: 'circle',
      cx: 50,
      cy: 26,
      r: 12,
      stroke: blue,
      strokeWidth: 7,
    }),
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
    isoCode: 'PI PF 015',
    labelRo: 'Loc amenajat pentru fumat',
    labelEn: 'Designated smoking area',
    shortRo: 'Loc fumat',
    category: 'utilities_hazards',
    searchTerms: ['fumat', 'tigara', 'loc', 'amenajat', 'scrumiera', 'pf015', 'iso 7001'],
    svgPrimitives: safetySigns['PI PF 015'],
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
