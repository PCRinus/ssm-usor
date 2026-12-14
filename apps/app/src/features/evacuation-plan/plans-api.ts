import {
  type EvacuationPlanScene,
  exportEvacuationPlanPdf,
  parseEvacuationPlan,
} from '@ssm-usor/evacuation-plan';
import { saveFile } from '@ssm-usor/ui/lib/save-file';
import { toast } from '@ssm-usor/ui/lib/toast';

import {
  type EvacuationPlanListResponseItemsItem as Summary,
  getEvacuationPlanPdf,
  getGetEvacuationPlanQueryKey,
  getListEvacuationPlansQueryKey,
  saveEvacuationPlan,
} from '@/api/generated/api';
import type { ApiRequestOptions } from '@/api/http';
import { useApi } from '@/api/use-api';

export function readScene(scene: string) {
  const parsed = parseEvacuationPlan(scene);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.data;
}

export async function downloadPosters(plan: Summary, request: ApiRequestOptions) {
  try {
    const file = await getEvacuationPlanPdf(plan.id, request);
    saveFile(
      file,
      file instanceof File
        ? file.name
        : `${plan.clientName} - ${plan.workplaceName} - ${plan.levelTitle}.pdf`
    );
  } catch {
    toast.error('Nu am putut descărca planul. Încearcă din nou.');
  }
}

export function usePlanStorage() {
  const { queryClient, key, request } = useApi();
  function refresh(clientId: string) {
    for (const params of [undefined, { clientId }])
      void queryClient.invalidateQueries({ queryKey: key(getListEvacuationPlansQueryKey(params)) });
  }
  async function save(
    plan: Pick<Summary, 'id' | 'clientId' | 'workplaceId' | 'version'>,
    scene: EvacuationPlanScene
  ) {
    const pdf = await exportEvacuationPlanPdf(scene);
    let binary = '';
    for (let i = 0; i < pdf.length; i += 0x8000)
      binary += String.fromCharCode(...pdf.subarray(i, i + 0x8000));
    const result = await saveEvacuationPlan(
      plan.id,
      {
        clientId: plan.clientId,
        workplaceId: plan.workplaceId,
        expectedVersion: plan.version,
        scene: JSON.stringify(scene),
        pdfBase64: btoa(binary),
      },
      request
    );
    const queryKey = key(getGetEvacuationPlanQueryKey(plan.id));
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData(queryKey, result);
    refresh(plan.clientId);
    return result.plan;
  }
  return { save, refresh };
}
