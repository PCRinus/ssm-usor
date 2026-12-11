export type {
  ComplianceCheckItem,
  ComplianceCheckLevel,
  LegendEntry,
  SyncedFireSafetyItem,
} from './checks';
export {
  computeAutoLegend,
  evaluateComplianceChecks,
  hasLiftOnPlan,
  isLiftProhibitionActive,
  isSyncedInventoryItemSatisfied,
  syncedItemAcceptedSymbolKinds,
  syncedItemToSymbolKind,
} from './checks';
export { EvacuationPlanEditor } from './editor/EvacuationPlanEditor';
export { SymbolIconSvg, VectorPrimitivesGroup } from './editor/SymbolSvg';
export type {
  EditorTool,
  EditorView,
  EvacuationPlanEditorProps,
  SelectionRef,
  TraceUnderlayState,
} from './editor/types';
export { buildPdfFilename } from './editor/types';
export type { RouteSnapTarget, SceneBounds, WallSnapResult } from './geometry';
export {
  buildOrthogonalRoute,
  clamp,
  computeSceneBounds,
  counterRotationForPoster,
  facingDirectionLabel,
  findRouteSnapTarget,
  posterRotationForFacing,
  rotatePointAround,
  snapOpeningToNearestWall,
  snapToGrid,
} from './geometry';
export type { ExportPdfOptions, PdfFontBytes } from './pdf';
export { exportEvacuationPlanPdf, renderPosterPagesToPdf } from './pdf';
export type {
  BuildPosterOptions,
  PosterClipRect,
  PosterElement,
  PosterPageDoc,
  PosterTransform,
} from './poster';
export {
  buildPosterPages,
  PAPER_DIMENSIONS_MM,
  renderPosterPageToSvgString,
  vectorPrimitivesToPosterElements,
  wrapTextLines,
} from './poster';
export type { PosterPreviewSvgProps } from './PosterPreviewSvg';
export { PosterPreviewSvg } from './PosterPreviewSvg';
export type {
  EvacuationDirection,
  EvacuationLabel,
  EvacuationLabelKind,
  EvacuationLabelSize,
  EvacuationLiftProhibitionMode,
  EvacuationOpening,
  EvacuationOpeningKind,
  EvacuationPaperFormat,
  EvacuationPillar,
  EvacuationPlanMeta,
  EvacuationPlanScene,
  EvacuationPoint,
  EvacuationPosterLayout,
  EvacuationPostingPoint,
  EvacuationRamp,
  EvacuationRoom,
  EvacuationRoomKind,
  EvacuationRoute,
  EvacuationRouteKind,
  EvacuationSmokingRule,
  EvacuationSymbol,
  EvacuationSymbolKind,
  EvacuationWall,
  ParseEvacuationPlanResult,
} from './schema';
export {
  CANVAS_GRID,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  cloneEvacuationPlan,
  evacuationDirections,
  evacuationDirectionSchema,
  evacuationLabelKinds,
  evacuationLabelKindSchema,
  evacuationLabelSchema,
  evacuationLabelSizes,
  evacuationLabelSizeSchema,
  evacuationLiftProhibitionModes,
  evacuationLiftProhibitionModeSchema,
  evacuationOpeningKinds,
  evacuationOpeningKindSchema,
  evacuationOpeningSchema,
  evacuationPaperFormats,
  evacuationPaperFormatSchema,
  evacuationPillarSchema,
  evacuationPlanMetaSchema,
  evacuationPlanSceneSchema,
  evacuationPointSchema,
  evacuationPosterLayouts,
  evacuationPosterLayoutSchema,
  evacuationPostingPointSchema,
  evacuationRampSchema,
  evacuationRoomKinds,
  evacuationRoomKindSchema,
  evacuationRoomSchema,
  evacuationRouteKinds,
  evacuationRouteKindSchema,
  evacuationRouteSchema,
  evacuationSmokingRules,
  evacuationSmokingRuleSchema,
  evacuationSymbolKinds,
  evacuationSymbolKindSchema,
  evacuationSymbolSchema,
  evacuationWallSchema,
  MAX_OCCUPANCY,
  parseEvacuationPlan,
} from './schema';
export type {
  FireEquipmentKindLike,
  FireInstallationKindLike,
  OpeningStyle,
  PaletteCategory,
  RoomStyle,
  SymbolDefinition,
  VectorPrimitive,
} from './symbols';
export {
  buildingWideInstallationKinds,
  equipmentKindToSymbolKind,
  fireEquipmentKindValues,
  fireInstallationKindValues,
  installationKindToSymbolKind,
  installationKindToSymbolKinds,
  isBuildingWideInstallationKind,
  ISO_COLORS,
  LEGEND_NON_SYMBOL_PRIMITIVES,
  matchesSearchQuery,
  normalizeSearchText,
  OPENING_STYLES,
  PALETTE_CATEGORY_LABELS,
  paletteCategories,
  ROOM_STYLES,
  SYMBOL_BY_KIND,
  SYMBOL_DEFINITIONS,
} from './symbols';
export type { StarterTemplateId, StarterTemplateMeta } from './templates';
export { createStarterPlan, STARTER_TEMPLATE_LIST, starterTemplateIds } from './templates';
