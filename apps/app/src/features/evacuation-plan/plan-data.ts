import { fireEquipmentKindLabels, fireInstallationKindLabels } from '@ssm-usor/contracts';
import {
  cloneEvacuationPlan,
  type EvacuationPlanScene,
  type SyncedFireSafetyItem,
} from '@ssm-usor/evacuation-plan';

import {
  getClient,
  getClientDocumentDetails,
  getClientFireSafety,
  listFireBuildings,
  listFireEquipment,
  listFireInstallations,
  listWorkplaces,
} from '@/api/generated/api';
import type { ApiRequestOptions } from '@/api/http';
import { workplaceAddress } from '@/features/clients/workplace-schema';
import { formatRoDate, romanianTodayIso } from '@/lib/dates';

export async function planDefaults(clientId: string, request: ApiRequestOptions) {
  const [{ client }, { items }, { documentDetails }, { fireSafety }, buildings] = await Promise.all(
    [
      getClient(clientId, request),
      listWorkplaces(clientId, request),
      getClientDocumentDetails(clientId, request),
      getClientFireSafety(clientId, request),
      listFireBuildings(clientId, request),
    ]
  );
  const sites = items
    .filter((w) => w.kind === 'fixed_space' && w.officeHasActivity)
    .map((w) => ({
      id: w.id,
      name: w.name,
      address: workplaceAddress(w),
      assemblyPoint: w.assemblyPoint ?? '',
      levels: buildings.items.find((b) => b.workplaceId === w.id)?.levels,
    }));
  return {
    clientId,
    companyName: client.legalName,
    approvedBy: documentDetails.legalRepresentativeName ?? client.legalRepresentativeName ?? '',
    smokingRule: fireSafety.smokingPolicy,
    sites,
    archived: !!client.archivedAt,
  };
}

export type PlanDefaults = Awaited<ReturnType<typeof planDefaults>>;

export function startScene(
  source: EvacuationPlanScene,
  defaults: PlanDefaults,
  site: PlanDefaults['sites'][number],
  levelTitle: string,
  fromPublic = false
) {
  const scene = cloneEvacuationPlan(source);
  scene.meta = {
    ...scene.meta,
    companyName: defaults.companyName,
    workplaceName: site.name,
    workplaceAddress: site.address,
    levelTitle: levelTitle.trim(),
    assemblyPoint: site.assemblyPoint,
    approvedBy: defaults.approvedBy,
    draftedBy: fromPublic ? scene.meta.draftedBy : '',
    maxOccupancy: fromPublic ? scene.meta.maxOccupancy : null,
    smokingRule: defaults.smokingRule ?? scene.meta.smokingRule,
    date: formatRoDate(romanianTodayIso()),
  };
  for (const symbol of scene.symbols) {
    delete symbol.linkedInventoryId;
    delete symbol.linkedInventoryKind;
  }
  return scene;
}

export async function workplaceInventory(
  clientId: string,
  workplaceId: string,
  request: ApiRequestOptions
): Promise<SyncedFireSafetyItem[]> {
  const [equipment, installations] = await Promise.all([
    listFireEquipment(clientId, request),
    listFireInstallations(clientId, request),
  ]);
  return [
    ...equipment.items
      .filter((e) => e.workplaceId === workplaceId)
      .map((e) => ({
        source: 'equipment' as const,
        id: e.id,
        kind: e.kind,
        wheeled: e.wheeled,
        location: e.location,
        label: e.label || fireEquipmentKindLabels[e.kind],
      })),
    ...installations.items
      .filter((e) => e.workplaceId === workplaceId)
      .map((e) => ({
        source: 'installation' as const,
        id: e.id,
        kind: e.kind,
        label: e.description || fireInstallationKindLabels[e.kind],
      })),
  ];
}
