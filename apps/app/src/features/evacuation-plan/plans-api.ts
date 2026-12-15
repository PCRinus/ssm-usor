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

export async function confirmPlanSave(
  id: string,
  attempt: Omit<SaveEvacuationPlanRequest, 'pdfBase64'>,
  request: ApiRequestOptions
) {
  const { plan } = await getEvacuationPlan(id, request);
  if (
    plan.clientId !== attempt.clientId ||
    plan.workplaceId !== attempt.workplaceId ||
    plan.version !== attempt.expectedVersion + 1
  )
    return;
  if (JSON.stringify(readScene(plan.scene)) === JSON.stringify(readScene(attempt.scene)))
    return plan;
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

    const confirmed = await confirmPlanSave(id, body, request).catch(() => undefined);
    if (!confirmed) throw error;
    return { plan: confirmed };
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
