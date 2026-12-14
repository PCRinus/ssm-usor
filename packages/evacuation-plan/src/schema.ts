import { z } from 'zod';

export const CANVAS_GRID = 20;
export const CANVAS_WIDTH = 860;
export const CANVAS_HEIGHT = 560;
export const MAX_OCCUPANCY = 100_000;
const COORD_MIN = -10_000;
const COORD_MAX = 10_000;
const DIMENSION_MIN = 1;
const DIMENSION_MAX = 10_000;

const coordSchema = z.number().finite().min(COORD_MIN).max(COORD_MAX);
const dimensionSchema = z.number().finite().min(DIMENSION_MIN).max(DIMENSION_MAX);
const angleSchema = z.number().finite().min(-360).max(360);

export const evacuationPaperFormats = ['A3', 'A4', 'A4_landscape'] as const;
export const evacuationPaperFormatSchema = z.enum(evacuationPaperFormats);
export type EvacuationPaperFormat = z.infer<typeof evacuationPaperFormatSchema>;

export const evacuationInstructionStyles = ['detailed', 'concise'] as const;
export const evacuationInstructionStyleSchema = z.enum(evacuationInstructionStyles);
export type EvacuationInstructionStyle = z.infer<typeof evacuationInstructionStyleSchema>;

export const evacuationPosterLayouts = ['romanian_3col', 'iso_23601', 'pvc_insert'] as const;
export const evacuationPosterLayoutSchema = z.enum(evacuationPosterLayouts);
export type EvacuationPosterLayout = z.infer<typeof evacuationPosterLayoutSchema>;

export const evacuationLiftProhibitionModes = ['auto', 'always', 'never'] as const;
export const evacuationLiftProhibitionModeSchema = z.enum(evacuationLiftProhibitionModes);
export type EvacuationLiftProhibitionMode = z.infer<typeof evacuationLiftProhibitionModeSchema>;

export const evacuationSmokingRules = ['designated_places', 'forbidden_everywhere'] as const;
export const evacuationSmokingRuleSchema = z.enum(evacuationSmokingRules);
export type EvacuationSmokingRule = z.infer<typeof evacuationSmokingRuleSchema>;

export const evacuationRoomKinds = [
  'office',
  'hallway',
  'stairs',
  'spiral_stairs',
  'lift',
  'wc',
  'storage',
  'terrace_refuge',
  'exterior_stairs',
  'exterior',
] as const;
export const evacuationRoomKindSchema = z.enum(evacuationRoomKinds);
export type EvacuationRoomKind = z.infer<typeof evacuationRoomKindSchema>;

export const evacuationOpeningKinds = [
  'single',
  'double',
  'sliding',
  'fire_rated',
  'garage',
  'window',
  'revolving',
] as const;
export const evacuationOpeningKindSchema = z.enum(evacuationOpeningKinds);
export type EvacuationOpeningKind = z.infer<typeof evacuationOpeningKindSchema>;

export const evacuationRouteKinds = ['primary', 'secondary'] as const;
export const evacuationRouteKindSchema = z.enum(evacuationRouteKinds);
export type EvacuationRouteKind = z.infer<typeof evacuationRouteKindSchema>;

export const evacuationLabelSizes = ['sm', 'md', 'lg'] as const;
export const evacuationLabelSizeSchema = z.enum(evacuationLabelSizes);
export type EvacuationLabelSize = z.infer<typeof evacuationLabelSizeSchema>;

export const evacuationLabelKinds = ['text', 'north_arrow'] as const;
export const evacuationLabelKindSchema = z.enum(evacuationLabelKinds);
export type EvacuationLabelKind = z.infer<typeof evacuationLabelKindSchema>;

export const evacuationDirections = [0, 90, 180, 270] as const;
export const evacuationDirectionSchema = z.union([
  z.literal(0),
  z.literal(90),
  z.literal(180),
  z.literal(270),
]);
export type EvacuationDirection = z.infer<typeof evacuationDirectionSchema>;

export const evacuationSymbolKinds = [
  'extinguisher',
  'extinguisher_wheeled',
  'sand_box',
  'fire_post',
  'fire_blanket',
  'equipment_other',
  'alarm_panel',
  'alarm_button',
  'hydrant_interior',
  'hose_reel',
  'hydrant_exterior',
  'sprinkler_station',
  'smoke_exhaust',
  'emergency_lighting',
  'lightning_protection',
  'gas_detection',
  'installation_other',
  'dry_riser',
  'exit_sign_left',
  'exit_sign_right',
  'first_aid',
  'assembly_point',
  'eyewash',
  'safety_shower',
  'stretcher',
  'aed',
  'evacuation_chair',
  'electrical_panel',
  'electricity_warning',
  'gas_valve',
  'water_valve',
  'emergency_stop',
  'flammable',
  'toxic',
  'corrosive',
  'radioactive',
  'pressurized_gas',
  'no_lift',
  'smoking_area',
] as const;
export const evacuationSymbolKindSchema = z.enum(evacuationSymbolKinds);
export type EvacuationSymbolKind = z.infer<typeof evacuationSymbolKindSchema>;

export const evacuationPointSchema = z.object({
  x: coordSchema,
  y: coordSchema,
});
export type EvacuationPoint = z.infer<typeof evacuationPointSchema>;

export const evacuationPlanMetaSchema = z.object({
  companyName: z.string().default(''),
  workplaceName: z.string().default(''),
  workplaceAddress: z.string().default(''),
  levelTitle: z.string().default(''),
  assemblyPoint: z.string().default(''),
  maxOccupancy: z.number().int().min(1).max(MAX_OCCUPANCY).nullable().default(null),
  draftedBy: z.string().default(''),
  approvedBy: z.string().default(''),
  date: z.string().default(''),
  paperFormat: evacuationPaperFormatSchema.default('A3'),
  layout: evacuationPosterLayoutSchema.default('romanian_3col'),
  instructionStyle: evacuationInstructionStyleSchema.default('detailed'),
  bilingual: z.boolean().default(true),
  liftProhibition: evacuationLiftProhibitionModeSchema.default('auto'),
  smokingRule: evacuationSmokingRuleSchema.default('designated_places'),
});
export type EvacuationPlanMeta = z.infer<typeof evacuationPlanMetaSchema>;

export const evacuationStairLayouts = ['u_turn', 'single'] as const;
export const evacuationStairLayoutSchema = z.enum(evacuationStairLayouts);
export type EvacuationStairLayout = z.infer<typeof evacuationStairLayoutSchema>;

export const evacuationRoomSchema = z.object({
  id: z.string().min(1),
  x: coordSchema,
  y: coordSchema,
  w: dimensionSchema,
  h: dimensionSchema,
  rotation: angleSchema.optional(),
  points: z.array(evacuationPointSchema).min(3).optional(),
  stairLayout: evacuationStairLayoutSchema.optional(),
  stairFlip: z.boolean().optional(),
  label: z.string(),
  kind: evacuationRoomKindSchema,
});
export type EvacuationRoom = z.infer<typeof evacuationRoomSchema>;

export const evacuationWallSchema = z.object({
  id: z.string().min(1),
  x1: coordSchema,
  y1: coordSchema,
  x2: coordSchema,
  y2: coordSchema,
  thickness: z.number().finite().positive().max(24).optional(),
});
export type EvacuationWall = z.infer<typeof evacuationWallSchema>;

export const evacuationPillarShapes = ['rect', 'round'] as const;
export const evacuationPillarShapeSchema = z.enum(evacuationPillarShapes);
export type EvacuationPillarShape = z.infer<typeof evacuationPillarShapeSchema>;

export const evacuationPillarSchema = z.object({
  id: z.string().min(1),
  x: coordSchema,
  y: coordSchema,
  w: dimensionSchema,
  h: dimensionSchema,
  rotation: angleSchema.optional(),
  shape: evacuationPillarShapeSchema.optional(),
});
export type EvacuationPillar = z.infer<typeof evacuationPillarSchema>;

export const evacuationRampSchema = z.object({
  id: z.string().min(1),
  x: coordSchema,
  y: coordSchema,
  w: dimensionSchema,
  h: dimensionSchema,
  direction: evacuationDirectionSchema,
  rotation: angleSchema.optional(),
  label: z.string().optional(),
});
export type EvacuationRamp = z.infer<typeof evacuationRampSchema>;

export const evacuationLabelSchema = z.object({
  id: z.string().min(1),
  x: coordSchema,
  y: coordSchema,
  text: z.string(),
  size: evacuationLabelSizeSchema.optional(),
  kind: evacuationLabelKindSchema.optional(),
  rotation: angleSchema.optional(),
});
export type EvacuationLabel = z.infer<typeof evacuationLabelSchema>;

export const evacuationOpeningSchema = z.object({
  id: z.string().min(1),
  x: coordSchema,
  y: coordSchema,
  angle: angleSchema,
  width: dimensionSchema,
  kind: evacuationOpeningKindSchema,
  isExit: z.boolean(),
  flipSwing: z.boolean().optional(),
});
export type EvacuationOpening = z.infer<typeof evacuationOpeningSchema>;

export const evacuationRouteSchema = z.object({
  id: z.string().min(1),
  kind: evacuationRouteKindSchema,
  points: z.array(evacuationPointSchema).min(2),
});
export type EvacuationRoute = z.infer<typeof evacuationRouteSchema>;

export const evacuationSymbolSchema = z.object({
  id: z.string().min(1),
  x: coordSchema,
  y: coordSchema,
  kind: evacuationSymbolKindSchema,
  label: z.string().optional(),
  linkedInventoryId: z.string().min(1).optional(),
  linkedInventoryKind: z.enum(['equipment', 'installation']).optional(),
});
export type EvacuationSymbol = z.infer<typeof evacuationSymbolSchema>;

export const evacuationPostingPointSchema = z.object({
  id: z.string().min(1),
  x: coordSchema,
  y: coordSchema,
  label: z.string(),
  facing: evacuationDirectionSchema,
});
export type EvacuationPostingPoint = z.infer<typeof evacuationPostingPointSchema>;

export const evacuationPlanSceneSchema = z.object({
  version: z.literal(1).default(1),
  meta: evacuationPlanMetaSchema,
  rooms: z.array(evacuationRoomSchema).default([]),
  walls: z.array(evacuationWallSchema).default([]),
  pillars: z.array(evacuationPillarSchema).default([]),
  ramps: z.array(evacuationRampSchema).default([]),
  labels: z.array(evacuationLabelSchema).default([]),
  openings: z.array(evacuationOpeningSchema).default([]),
  routes: z.array(evacuationRouteSchema).default([]),
  symbols: z.array(evacuationSymbolSchema).default([]),
  postingPoints: z.array(evacuationPostingPointSchema).default([]),
});
export type EvacuationPlanScene = z.infer<typeof evacuationPlanSceneSchema>;

export type ParseEvacuationPlanResult =
  { ok: true; data: EvacuationPlanScene } | { ok: false; error: string };

export function parseEvacuationPlan(input: unknown): ParseEvacuationPlanResult {
  let candidate = input;
  if (typeof input === 'string') {
    try {
      candidate = JSON.parse(input);
    } catch {
      return { ok: false, error: 'Conținut JSON invalid.' };
    }
  }
  const parsed = evacuationPlanSceneSchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join('.');
    const message = issue
      ? path
        ? `${path}: ${issue.message}`
        : issue.message
      : 'Plan de evacuare invalid.';
    return { ok: false, error: message };
  }
  return { ok: true, data: parsed.data };
}

export function cloneEvacuationPlan(plan: EvacuationPlanScene): EvacuationPlanScene {
  return structuredClone(plan);
}
