import { cloneEvacuationPlan, type EvacuationPlanScene } from './schema';

export const starterTemplateIds = [
  'birou_parter',
  'pensiune_camera',
  'cafenea_comercial',
  'plan_gol',
] as const;
export type StarterTemplateId = (typeof starterTemplateIds)[number];

export interface StarterTemplateMeta {
  id: StarterTemplateId;
  name: string;
  description: string;
}

export const STARTER_TEMPLATE_LIST: readonly StarterTemplateMeta[] = [
  {
    id: 'birou_parter',
    name: 'Birou Parter (2 puncte de afișare)',
    description: 'Birou cu hol central, recepție, lift, casă de scări și 2 afișe rotite (A3).',
  },
  {
    id: 'pensiune_camera',
    name: 'Pensiune / Cameră cazare (A4)',
    description: 'Plan de ușă pentru cameră de cazare, bilingv RO + EN, format A4 portret.',
  },
  {
    id: 'cafenea_comercial',
    name: 'Spațiu comercial / Cafenea (A3)',
    description: 'Sală consumație, bucătărie, depozit, terasă și 2 ieșiri de urgență.',
  },
  {
    id: 'plan_gol',
    name: 'Plan gol (de la zero)',
    description: 'Grilă goală pregătită pentru desenare sau trasare peste un releveu.',
  },
];

const TEMPLATES: Record<StarterTemplateId, EvacuationPlanScene> = {
  birou_parter: {
    version: 1,
    meta: {
      companyName: 'S.C. NORDIC DESIGN S.R.L.',
      workplaceName: 'Sediu administrativ',
      workplaceAddress: 'Str. Avram Iancu nr. 14, Cluj-Napoca',
      levelTitle: 'PARTER',
      assemblyPoint: 'Parcarea din fața clădirii (Str. Avram Iancu)',
      maxOccupancy: 35,
      draftedBy: '',
      approvedBy: 'Elena Ionescu (Administrator)',
      date: '',
      paperFormat: 'A3',
      layout: 'romanian_3col',
      bilingual: true,
      liftProhibition: 'auto',
      smokingRule: 'designated_places',
    },
    rooms: [
      { id: 'r1', x: 100, y: 60, w: 220, h: 160, label: 'Birou 1 (Proiectare)', kind: 'office' },
      { id: 'r2', x: 320, y: 60, w: 220, h: 160, label: 'Birou 2 (Contabilitate)', kind: 'office' },
      { id: 'r3', x: 540, y: 60, w: 200, h: 160, label: 'Sală ședințe', kind: 'office' },
      { id: 'r4', x: 100, y: 220, w: 640, h: 100, label: 'Hol central', kind: 'hallway' },
      { id: 'r5', x: 100, y: 320, w: 220, h: 160, label: 'Recepție', kind: 'office' },
      { id: 'r6', x: 320, y: 320, w: 140, h: 160, label: 'Grup sanitar', kind: 'wc' },
      { id: 'r7', x: 460, y: 320, w: 100, h: 160, label: 'Lift', kind: 'lift' },
      { id: 'r8', x: 560, y: 320, w: 180, h: 160, label: 'Casă de scări', kind: 'stairs' },
    ],
    walls: [],
    pillars: [],
    ramps: [],
    labels: [],
    openings: [
      {
        id: 'd1',
        x: 200,
        y: 220,
        orientation: 'h',
        width: 44,
        kind: 'single',
        isExit: false,
        flipSwing: true,
      },
      {
        id: 'd2',
        x: 420,
        y: 220,
        orientation: 'h',
        width: 44,
        kind: 'single',
        isExit: false,
        flipSwing: true,
      },
      {
        id: 'd3',
        x: 640,
        y: 220,
        orientation: 'h',
        width: 44,
        kind: 'single',
        isExit: false,
        flipSwing: true,
      },
      { id: 'd4', x: 200, y: 320, orientation: 'h', width: 48, kind: 'single', isExit: false },
      { id: 'd5', x: 380, y: 320, orientation: 'h', width: 38, kind: 'single', isExit: false },
      { id: 'd6', x: 640, y: 320, orientation: 'h', width: 52, kind: 'fire_rated', isExit: true },
      { id: 'd7', x: 200, y: 480, orientation: 'h', width: 72, kind: 'double', isExit: true },
    ],
    routes: [
      {
        id: 'rt1',
        kind: 'primary',
        points: [
          { x: 200, y: 160 },
          { x: 200, y: 270 },
          { x: 200, y: 400 },
          { x: 200, y: 505 },
        ],
      },
      {
        id: 'rt2',
        kind: 'primary',
        points: [
          { x: 420, y: 160 },
          { x: 420, y: 270 },
          { x: 200, y: 270 },
        ],
      },
      {
        id: 'rt3',
        kind: 'secondary',
        points: [
          { x: 640, y: 160 },
          { x: 640, y: 270 },
          { x: 640, y: 380 },
        ],
      },
      {
        id: 'rt4',
        kind: 'secondary',
        points: [
          { x: 420, y: 270 },
          { x: 640, y: 270 },
        ],
      },
    ],
    symbols: [
      { id: 's1', x: 140, y: 360, kind: 'extinguisher', label: 'P6 #1' },
      { id: 's2', x: 560, y: 240, kind: 'extinguisher', label: 'P6 #2' },
      { id: 's3', x: 140, y: 240, kind: 'hydrant_interior', label: 'H1' },
      { id: 's4', x: 260, y: 440, kind: 'alarm_button', label: 'B1' },
      { id: 's5', x: 280, y: 360, kind: 'first_aid' },
      { id: 's6', x: 140, y: 100, kind: 'electrical_panel', label: 'TEG' },
      { id: 's7', x: 200, y: 520, kind: 'exit_sign_right' },
      { id: 's8', x: 340, y: 520, kind: 'assembly_point', label: 'Parcare' },
    ],
    postingPoints: [
      { id: 'p1', x: 260, y: 400, label: 'Afiș 1 — Recepție', facing: 0 },
      { id: 'p2', x: 480, y: 300, label: 'Afiș 2 — Hol central', facing: 180 },
    ],
  },

  pensiune_camera: {
    version: 1,
    meta: {
      companyName: 'PENSIUNEA TRANSILVANIA S.R.L.',
      workplaceName: 'Corp Cazare',
      workplaceAddress: 'Str. Brașovului nr. 5, Sibiu',
      levelTitle: 'ETAJ 1 — CAMERA 104',
      assemblyPoint: 'Curtea interioară — lângă poarta principală',
      maxOccupancy: 24,
      draftedBy: '',
      approvedBy: 'Maria Stoica (Administrator)',
      date: '',
      paperFormat: 'A4',
      layout: 'iso_23601',
      bilingual: true,
      liftProhibition: 'auto',
      smokingRule: 'forbidden_everywhere',
    },
    rooms: [
      { id: 'r1', x: 140, y: 80, w: 180, h: 160, label: 'Camera 103', kind: 'office' },
      { id: 'r2', x: 320, y: 80, w: 200, h: 160, label: 'CAMERA 104', kind: 'office' },
      { id: 'r3', x: 520, y: 80, w: 180, h: 160, label: 'Camera 105', kind: 'office' },
      { id: 'r4', x: 140, y: 240, w: 560, h: 100, label: 'Coridor Etaj 1', kind: 'hallway' },
      { id: 'r5', x: 140, y: 340, w: 180, h: 140, label: 'Casă de scări', kind: 'stairs' },
      { id: 'r6', x: 320, y: 340, w: 100, h: 140, label: 'Lift', kind: 'lift' },
    ],
    walls: [],
    pillars: [],
    ramps: [],
    labels: [],
    openings: [
      {
        id: 'd1',
        x: 420,
        y: 240,
        orientation: 'h',
        width: 44,
        kind: 'single',
        isExit: false,
        flipSwing: true,
      },
      { id: 'd2', x: 220, y: 340, orientation: 'h', width: 52, kind: 'fire_rated', isExit: true },
    ],
    routes: [
      {
        id: 'rt1',
        kind: 'primary',
        points: [
          { x: 420, y: 210 },
          { x: 420, y: 290 },
          { x: 220, y: 290 },
          { x: 220, y: 390 },
        ],
      },
    ],
    symbols: [
      { id: 's1', x: 500, y: 300, kind: 'extinguisher', label: 'P6' },
      { id: 's2', x: 280, y: 320, kind: 'alarm_button', label: 'B-E1' },
      { id: 's3', x: 220, y: 420, kind: 'exit_sign_left' },
    ],
    postingPoints: [{ id: 'p1', x: 420, y: 220, label: 'Ușa Camerei 104 (interior)', facing: 180 }],
  },

  cafenea_comercial: {
    version: 1,
    meta: {
      companyName: 'S.C. BOABE PRĂJITE S.R.L.',
      workplaceName: 'Cafenea',
      workplaceAddress: 'Bd. Eroilor nr. 28, Cluj-Napoca',
      levelTitle: 'PARTER — SPAȚIU COMERCIAL',
      assemblyPoint: 'Piațeta pietonală din fața intrării (Bd. Eroilor)',
      maxOccupancy: 45,
      draftedBy: '',
      approvedBy: 'Radu Munteanu (Administrator)',
      date: '',
      paperFormat: 'A3',
      layout: 'romanian_3col',
      bilingual: true,
      liftProhibition: 'auto',
      smokingRule: 'designated_places',
    },
    rooms: [
      { id: 'r1', x: 100, y: 80, w: 380, h: 240, label: 'Sală consumație', kind: 'office' },
      { id: 'r2', x: 480, y: 80, w: 200, h: 140, label: 'Bar / Bucătărie', kind: 'storage' },
      { id: 'r3', x: 480, y: 220, w: 200, h: 100, label: 'Depozit marfă', kind: 'storage' },
      { id: 'r4', x: 100, y: 320, w: 160, h: 120, label: 'Grup sanitar', kind: 'wc' },
      { id: 'r5', x: 260, y: 320, w: 220, h: 120, label: 'Hol intrare', kind: 'hallway' },
      {
        id: 'r6',
        x: 480,
        y: 320,
        w: 200,
        h: 120,
        label: 'Terasă exterioară',
        kind: 'terrace_refuge',
      },
    ],
    walls: [],
    pillars: [],
    ramps: [],
    labels: [{ id: 'l1', x: 370, y: 495, text: 'Bd. Eroilor', size: 'sm', kind: 'text' }],
    openings: [
      { id: 'd1', x: 480, y: 150, orientation: 'v', width: 44, kind: 'single', isExit: false },
      { id: 'd2', x: 480, y: 270, orientation: 'v', width: 40, kind: 'single', isExit: false },
      {
        id: 'd3',
        x: 260,
        y: 380,
        orientation: 'v',
        width: 38,
        kind: 'single',
        isExit: false,
        flipSwing: true,
      },
      { id: 'd4', x: 370, y: 320, orientation: 'h', width: 64, kind: 'double', isExit: false },
      { id: 'd5', x: 370, y: 440, orientation: 'h', width: 68, kind: 'double', isExit: true },
      { id: 'd6', x: 680, y: 270, orientation: 'v', width: 46, kind: 'single', isExit: true },
    ],
    routes: [
      {
        id: 'rt1',
        kind: 'primary',
        points: [
          { x: 240, y: 180 },
          { x: 370, y: 180 },
          { x: 370, y: 380 },
          { x: 370, y: 465 },
        ],
      },
      {
        id: 'rt2',
        kind: 'secondary',
        points: [
          { x: 580, y: 150 },
          { x: 580, y: 270 },
          { x: 720, y: 270 },
        ],
      },
    ],
    symbols: [
      { id: 's1', x: 300, y: 400, kind: 'extinguisher', label: 'P6' },
      { id: 's2', x: 520, y: 120, kind: 'extinguisher', label: 'G2' },
      { id: 's3', x: 640, y: 120, kind: 'fire_blanket', label: 'PA1' },
      { id: 's4', x: 520, y: 180, kind: 'first_aid' },
      { id: 's5', x: 520, y: 280, kind: 'electrical_panel', label: 'TE' },
      { id: 's6', x: 640, y: 180, kind: 'gas_valve', label: 'GAZ' },
      { id: 's7', x: 380, y: 480, kind: 'exit_sign_right' },
      { id: 's8', x: 520, y: 480, kind: 'assembly_point', label: 'Piațetă' },
    ],
    postingPoints: [{ id: 'p1', x: 440, y: 380, label: 'Hol intrare', facing: 0 }],
  },

  plan_gol: {
    version: 1,
    meta: {
      companyName: '',
      workplaceName: '',
      workplaceAddress: '',
      levelTitle: 'PARTER',
      assemblyPoint: '',
      maxOccupancy: null,
      draftedBy: '',
      approvedBy: '',
      date: '',
      paperFormat: 'A3',
      layout: 'romanian_3col',
      bilingual: true,
      liftProhibition: 'auto',
      smokingRule: 'designated_places',
    },
    rooms: [],
    walls: [],
    pillars: [],
    ramps: [],
    labels: [],
    openings: [],
    routes: [],
    symbols: [],
    postingPoints: [],
  },
};

export function createStarterPlan(id: StarterTemplateId = 'birou_parter'): EvacuationPlanScene {
  return cloneEvacuationPlan(TEMPLATES[id]);
}
