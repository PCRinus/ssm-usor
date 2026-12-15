import {
  type EvacuationPlanScene,
  exportEvacuationPlanPdf,
  parseEvacuationPlan,
} from '@ssm-usor/evacuation-plan';
import { saveFile } from '@ssm-usor/ui/lib/save-file';
import { toast } from '@ssm-usor/ui/lib/toast';

import {
  type EvacuationPlanListResponseItemsItem as Summary,
  getEvacuationPlan,
  getEvacuationPlanPdf,
  getGetEvacuationPlanQueryKey,
  getListEvacuationPlansQueryKey,
  saveEvacuationPlan,
  type SaveEvacuationPlanRequest,
} from '@/api/generated/api';
import { ApiHttpError, type ApiRequestOptions } from '@/api/http';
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

export async function saveWithConfirmation(
  id: string,
  body: SaveEvacuationPlanRequest,
  request: ApiRequestOptions
) {
  try {
    return await saveEvacuationPlan(id, body, request);
  } catch (error) {
    if (error instanceof ApiHttpError && error.status < 500 && error.status !== 409) throw error;

    // A committed write can lose its response. Only acknowledge the exact edit at the next version.
    const current = await getEvacuationPlan(id, request).catch(() => null);
    if (
      !current ||
      current.plan.clientId !== body.clientId ||
      current.plan.workplaceId !== body.workplaceId ||
      current.plan.version !== body.expectedVersion + 1 ||
      JSON.stringify(readScene(current.plan.scene)) !== JSON.stringify(readScene(body.scene))
    )
      throw error;
    return current;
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
    const result = await saveWithConfirmation(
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
