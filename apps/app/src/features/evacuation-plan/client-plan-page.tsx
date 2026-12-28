import {
  EvacuationPlanEditor,
  type EvacuationPlanScene,
  parseEvacuationPlan,
} from '@ssm-usor/evacuation-plan';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { useQuery } from '@tanstack/react-query';
import { useBlocker, useNavigate } from '@tanstack/react-router';
import { Download, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
  deleteEvacuationPlan,
  type EvacuationPlanResponsePlan,
  getGetEvacuationPlanQueryKey,
  useGetEvacuationPlan,
} from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import { useApi } from '@/api/use-api';
import { BackLink } from '@/components/back-link';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { LoadFailed } from '@/components/load-failed';
import { useMe } from '@/features/account/use-me';
import { onlySettingsChange } from '@/features/settings/settings-search';
import { commonFailure } from '@/lib/api-errors';

import { workplaceInventory } from './plan-data';
import { planSaves, type SaveState } from './plan-saves';
import { PlanWizard } from './plan-wizard';
import { confirmPlanSave, downloadPosters, usePlanStorage } from './plans-api';
import { usePlans } from './use-plans';

function Back() {
  return <BackLink to="/planuri-de-evacuare" label="Înapoi la planuri" />;
}

export function ClientPlanPage({ planId }: { planId: string }) {
  const { key, request } = useApi();
  const me = useMe();
  const query = useGetEvacuationPlan(planId, {
    request,
    query: {
      queryKey: key(getGetEvacuationPlanQueryKey(planId)),
      refetchOnMount: 'always',
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  });
  // The thumbnail can have an older version. Drawing takes its initial scene only once.
  if (!query.isFetchedAfterMount || query.isPending) return <Skeleton className="h-full" />;
  if (!query.data || query.isError)
    return (
      <div className="space-y-4">
        <Back />
        <LoadFailed error={query.error} onRetry={() => void query.refetch()}>
          Nu am putut deschide planul.
        </LoadFailed>
      </div>
    );
  const { plan } = query.data;
  const scene = parseEvacuationPlan(plan.scene);
  if (!plan.editable || me.data?.subscription?.access === 'read_only' || !scene.ok)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Back />
        <h1 className="text-xl font-semibold">
          {plan.levelTitle} · {plan.clientName}
        </h1>
        <Button onClick={() => void downloadPosters(plan, request)}>
          <Download />
          Descarcă PDF
        </Button>
        {!scene.ok && <Notice variant="destructive">Schița nu poate fi deschisă.</Notice>}
      </div>
    );
  return <Drawing plan={plan} initial={scene.data} />;
}

function Drawing({
  plan,
  initial,
}: {
  plan: EvacuationPlanResponsePlan;
  initial: EvacuationPlanScene;
}) {
  const { key, request, queryClient } = useApi();
  const navigate = useNavigate();
  const { save, refresh } = usePlanStorage();
  const [value, setValue] = useState(initial);
  const [status, setStatus] = useState<SaveState>('saved');
  const [failure, setFailure] = useState<string>();
  const [wizard, setWizard] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();
  const [saves] = useState(() =>
    planSaves(
      plan,
      save,
      (next, error) => {
        setStatus(next);
        setFailure(
          next === 'failed'
            ? (commonFailure(error) ??
                (error instanceof ApiHttpError && error.status === 409
                  ? 'Planul s-a schimbat între timp. Descarcă schița ta ca PDF înainte de a reîncărca pagina.'
                  : 'Nu am putut salva planul. Schimbările sunt încă aici.'))
            : undefined
        );
      },
      (record, scene) =>
        confirmPlanSave(
          record.id,
          {
            clientId: record.clientId,
            workplaceId: record.workplaceId,
            expectedVersion: record.version,
            scene: JSON.stringify(scene),
          },
          request
        )
    )
  );
  useEffect(() => () => saves.stop(), [saves]);
  useBlocker({
    shouldBlockFn: async (move) =>
      !onlySettingsChange(move) &&
      !(await saves.flush()) &&
      !window.confirm('Planul nu s-a salvat. Pleci fără să păstrezi modificările?'),
    enableBeforeUnload: saves.dirty,
  });
  const inventory = useQuery({
    queryKey: key(['evacuation-inventory', plan.clientId, plan.workplaceId]),
    queryFn: ({ signal }) =>
      workplaceInventory(plan.clientId, plan.workplaceId, { ...request, signal }),
  });
  const siblings = usePlans(plan.clientId);
  const places = new Map<string, string[]>();
  for (const other of siblings.data?.items ?? []) {
    if (other.id === plan.id || other.workplaceId !== plan.workplaceId) continue;
    for (const id of new Set(other.linkedInventoryIds))
      places.set(id, [...(places.get(id) ?? []), other.levelTitle]);
  }
  async function remove() {
    setDeleteError(undefined);
    try {
      await deleteEvacuationPlan(plan.id, { version: saves.version() }, request);
      refresh(plan.clientId);
      await navigate({ to: '/planuri-de-evacuare', replace: true });
      queryClient.removeQueries({ queryKey: key(getGetEvacuationPlanQueryKey(plan.id)) });
    } catch (cause) {
      setDeleteError(
        commonFailure(cause) ?? 'Nu am putut șterge planul. Reîncarcă pagina și încearcă din nou.'
      );
    }
  }
  const removeButton = (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Șterge planul"
      title="Șterge planul"
      disabled={status !== 'saved'}
      onClick={() => setDeleting(true)}
    >
      <Trash2 />
    </Button>
  );
  return (
    <>
      <EvacuationPlanEditor
        className="min-h-0 flex-1"
        value={value}
        onChange={(next) => {
          setValue(next);
          saves.change(next);
        }}
        inventory={inventory.data?.map((item) => ({ ...item, otherPlans: places.get(item.id) }))}
        onNewPlan={() => {
          void saves.flush().then((ok) => {
            if (ok) setWizard(true);
          });
        }}
        headerLeft={
          <>
            <Back />
            <div className="grid min-w-0">
              <span className="truncate text-sm font-semibold">
                {value.meta.levelTitle || 'Plan fără titlu'}
              </span>
              <span className="hidden truncate text-xs text-muted-foreground sm:block">
                {plan.clientName} · {plan.workplaceName}
              </span>
            </div>
            <span className="hidden md:contents">{removeButton}</span>
          </>
        }
        statusPending={status === 'saving'}
        statusText={failure ? null : status === 'saving' ? 'Se salvează…' : 'Salvat'}
        banner={
          <>
            <div className="flex items-center justify-between gap-2 border-b bg-card px-3 py-1 text-xs md:hidden">
              <span className="truncate">
                {plan.clientName} · {plan.workplaceName}
              </span>
              <span className="shrink-0 text-muted-foreground" role="status">
                {status === 'saving' ? 'Se salvează…' : status === 'saved' ? 'Salvat' : ''}
              </span>
              {removeButton}
            </div>
            {failure ? (
              <Notice
                variant="destructive"
                action={
                  <Button variant="bordered" onClick={() => void saves.flush()}>
                    Încearcă din nou
                  </Button>
                }
              >
                {failure}
              </Notice>
            ) : inventory.isError ? (
              <LoadFailed onRetry={() => void inventory.refetch()}>
                Nu am putut încărca mijloacele de apărare.
              </LoadFailed>
            ) : null}
          </>
        }
      />
      <PlanWizard open={wizard} initialClient={plan.clientId} close={() => setWizard(false)} />
      <ConfirmDialog
        open={deleting}
        title="Ștergi planul de evacuare?"
        testId="delete-plan"
        confirmLabel="Șterge planul"
        pendingLabel="Se șterge…"
        error={deleteError}
        onClose={() => {
          setDeleting(false);
          setDeleteError(undefined);
        }}
        onConfirm={remove}
      >
        Planul „{value.meta.levelTitle}” de la {plan.workplaceName} și toate afișele lui vor fi
        șterse definitiv.
      </ConfirmDialog>
    </>
  );
}
