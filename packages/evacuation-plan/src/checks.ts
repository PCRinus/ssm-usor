import type { EvacuationPlanScene, EvacuationSymbol, EvacuationSymbolKind } from './schema';
import {
  equipmentKindToSymbolKind,
  type FireEquipmentKindLike,
  type FireInstallationKindLike,
  installationKindToSymbolKind,
  installationKindToSymbolKinds,
  isBuildingWideInstallationKind,
  LEGEND_NON_SYMBOL_PRIMITIVES,
  SYMBOL_BY_KIND,
  SYMBOL_DEFINITIONS,
  type VectorPrimitive,
} from './symbols';

export interface SyncedFireSafetyItem {
  id: string;
  source: 'equipment' | 'installation';
  kind: FireEquipmentKindLike | FireInstallationKindLike;
  label: string;
  wheeled?: boolean;
  location?: string | null;
}

export function syncedItemToSymbolKind(item: SyncedFireSafetyItem): EvacuationSymbolKind {
  if (item.source === 'equipment') {
    return equipmentKindToSymbolKind(item.kind as FireEquipmentKindLike, {
      wheeled: item.wheeled,
    });
  }
  return installationKindToSymbolKind(item.kind as FireInstallationKindLike);
}

export function syncedItemAcceptedSymbolKinds(
  item: SyncedFireSafetyItem
): readonly EvacuationSymbolKind[] {
  if (item.source === 'equipment') {
    if (item.kind === 'extinguisher') {
      return item.wheeled ? ['extinguisher_wheeled'] : ['extinguisher', 'extinguisher_wheeled'];
    }
    return [equipmentKindToSymbolKind(item.kind as FireEquipmentKindLike)];
  }
  return installationKindToSymbolKinds(item.kind as FireInstallationKindLike);
}

export function isSyncedInventoryItemSatisfied(
  item: SyncedFireSafetyItem,
  symbols: readonly EvacuationSymbol[]
): boolean {
  if (symbols.some((s) => s.linkedInventoryId === item.id)) {
    return true;
  }
  if (item.source === 'installation') {
    const acceptedKinds = installationKindToSymbolKinds(item.kind as FireInstallationKindLike);
    return symbols.some((s) => acceptedKinds.includes(s.kind));
  }
  return false;
}

export function hasLiftOnPlan(plan: EvacuationPlanScene): boolean {
  return plan.rooms.some((r) => r.kind === 'lift');
}

export function isLiftProhibitionActive(plan: EvacuationPlanScene): boolean {
  if (plan.meta.liftProhibition === 'always') return true;
  if (plan.meta.liftProhibition === 'never') return false;
  return hasLiftOnPlan(plan);
}

export interface LegendEntry {
  id: string;
  labelRo: string;
  labelEn: string;
  primitives: readonly VectorPrimitive[];
}

export function computeAutoLegend(plan: EvacuationPlanScene): LegendEntry[] {
  const entries: LegendEntry[] = [];

  if (plan.postingPoints.length > 0) {
    entries.push({
      id: 'posting_point',
      labelRo: 'Vă aflați aici',
      labelEn: 'You are here',
      primitives: LEGEND_NON_SYMBOL_PRIMITIVES.posting_point,
    });
  }
  if (plan.routes.some((r) => r.kind === 'primary')) {
    entries.push({
      id: 'route_primary',
      labelRo: 'Traseu principal de evacuare',
      labelEn: 'Primary evacuation route',
      primitives: LEGEND_NON_SYMBOL_PRIMITIVES.route_primary,
    });
  }
  if (plan.routes.some((r) => r.kind === 'secondary')) {
    entries.push({
      id: 'route_secondary',
      labelRo: 'Traseu secundar de evacuare',
      labelEn: 'Secondary evacuation route',
      primitives: LEGEND_NON_SYMBOL_PRIMITIVES.route_secondary,
    });
  }
  if (plan.openings.some((o) => o.isExit)) {
    entries.push({
      id: 'door_exit',
      labelRo: 'Ieșire de urgență',
      labelEn: 'Emergency exit',
      primitives: LEGEND_NON_SYMBOL_PRIMITIVES.door_exit,
    });
  }

  const placedKinds = new Set<EvacuationSymbolKind>(plan.symbols.map((s) => s.kind));
  for (const def of SYMBOL_DEFINITIONS) {
    if (placedKinds.has(def.kind)) {
      entries.push({
        id: `symbol:${def.kind}`,
        labelRo: def.labelRo,
        labelEn: def.labelEn,
        primitives: def.svgPrimitives,
      });
    }
  }

  if (
    plan.rooms.some(
      (r) => r.kind === 'stairs' || r.kind === 'spiral_stairs' || r.kind === 'exterior_stairs'
    )
  ) {
    entries.push({
      id: 'stairs',
      labelRo: 'Casă de scări',
      labelEn: 'Staircase',
      primitives: LEGEND_NON_SYMBOL_PRIMITIVES.stairs,
    });
  }

  if (plan.rooms.some((r) => r.kind === 'terrace_refuge')) {
    entries.push({
      id: 'terrace_refuge',
      labelRo: 'Terasă / zonă de refugiu',
      labelEn: 'Refuge terrace',
      primitives: LEGEND_NON_SYMBOL_PRIMITIVES.terrace_refuge,
    });
  }

  if (isLiftProhibitionActive(plan) && !placedKinds.has('no_lift')) {
    const noLift = SYMBOL_BY_KIND.no_lift;
    entries.push({
      id: 'symbol:no_lift',
      labelRo: noLift.labelRo,
      labelEn: noLift.labelEn,
      primitives: noLift.svgPrimitives,
    });
  }

  return entries;
}

export type ComplianceCheckLevel = 'ok' | 'warn' | 'error';

export interface ComplianceCheckItem {
  id: string;
  level: ComplianceCheckLevel;
  message: string;
}

export function evaluateComplianceChecks(
  plan: EvacuationPlanScene,
  inventory?: readonly SyncedFireSafetyItem[]
): ComplianceCheckItem[] {
  const checks: ComplianceCheckItem[] = [];

  const exitCount =
    plan.openings.filter((o) => o.isExit).length +
    plan.symbols.filter((s) => s.kind === 'exit_sign_left' || s.kind === 'exit_sign_right').length;
  checks.push(
    exitCount > 0
      ? {
          id: 'exits',
          level: 'ok',
          message: `${exitCount} ${exitCount === 1 ? 'ieșire de urgență marcată' : 'ieșiri de urgență marcate'} pe plan.`,
        }
      : {
          id: 'exits',
          level: 'error',
          message: 'Marchează cel puțin o ieșire de urgență (ușă verde sau indicator E001/E002).',
        }
  );

  checks.push(
    plan.routes.length > 0
      ? {
          id: 'routes',
          level: 'ok',
          message: `${plan.routes.length} ${plan.routes.length === 1 ? 'traseu verde' : 'trasee verzi'} de evacuare (OMAI 163/2007 art. 29).`,
        }
      : {
          id: 'routes',
          level: 'error',
          message: 'Desenează cel puțin un traseu verde de evacuare.',
        }
  );

  checks.push(
    plan.postingPoints.length > 0
      ? {
          id: 'posting_points',
          level: 'ok',
          message: `${plan.postingPoints.length} ${plan.postingPoints.length === 1 ? 'punct „Vă aflați aici”' : 'puncte „Vă aflați aici” (afișe distincte)'}.`,
        }
      : {
          id: 'posting_points',
          level: 'error',
          message: 'Plasează cel puțin un punct „Vă aflați aici” (SR ISO 23601).',
        }
  );

  const hasAssemblyText = plan.meta.assemblyPoint.trim().length > 0;
  const hasAssemblySymbol = plan.symbols.some((s) => s.kind === 'assembly_point');
  checks.push(
    hasAssemblyText || hasAssemblySymbol
      ? {
          id: 'assembly_point',
          level: 'ok',
          message: hasAssemblyText
            ? `Punct de adunare: ${plan.meta.assemblyPoint.trim()}.`
            : 'Simbol punct de adunare (E007) amplasat pe schiță.',
        }
      : {
          id: 'assembly_point',
          level: 'warn',
          message: 'Completează locul de adunare exterior sau plasează simbolul E007.',
        }
  );

  const fireDefenceCount = plan.symbols.filter(
    (s) => SYMBOL_BY_KIND[s.kind].category === 'fire_defence'
  ).length;
  checks.push(
    fireDefenceCount > 0
      ? {
          id: 'fire_defence',
          level: 'ok',
          message: `${fireDefenceCount} ${fireDefenceCount === 1 ? 'mijloc de apărare amplasat' : 'mijloace de apărare amplasate'} pe schiță.`,
        }
      : {
          id: 'fire_defence',
          level: 'warn',
          message:
            'Nu ai plasat încă mijloace de apărare (stingătoare, hidranți, butoane de alarmare).',
        }
  );

  if (hasLiftOnPlan(plan)) {
    checks.push(
      isLiftProhibitionActive(plan)
        ? {
            id: 'lift_prohibition',
            level: 'ok',
            message: 'Lift detectat — interdicția „Nu folosiți liftul” este activă pe afiș.',
          }
        : {
            id: 'lift_prohibition',
            level: 'error',
            message:
              'Ai un lift pe plan, dar interdicția de folosire a liftului în caz de incendiu este dezactivată.',
          }
    );
  }

  if (inventory && inventory.length > 0) {
    const pointBasedItems = inventory.filter(
      (item) =>
        item.source === 'equipment' ||
        !isBuildingWideInstallationKind(item.kind as FireInstallationKindLike)
    );
    if (pointBasedItems.length > 0) {
      const missingCount = pointBasedItems.filter(
        (item) => !isSyncedInventoryItemSatisfied(item, plan.symbols)
      ).length;
      checks.push(
        missingCount === 0
          ? {
              id: 'synced_inventory',
              level: 'ok',
              message:
                'Toate mijloacele de apărare ale punctului de lucru sunt amplasate pe schiță.',
            }
          : {
              id: 'synced_inventory',
              level: 'warn',
              message: `Mai ai ${missingCount} ${missingCount === 1 ? 'mijloc de apărare neplasat' : 'mijloace de apărare neplasate'} din lista punctului de lucru.`,
            }
      );
    }
  }

  return checks;
}
