import { formatCui } from '@ssm-usor/contracts';
import {
  createStarterPlan,
  type EvacuationPlanScene,
  STARTER_TEMPLATE_LIST,
  type StarterTemplateId,
} from '@ssm-usor/evacuation-plan';
import { Button } from '@ssm-usor/ui/components/button';
import { Input } from '@ssm-usor/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ssm-usor/ui/components/native-select';
import { Notice } from '@ssm-usor/ui/components/notice';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Building2, ChevronRight, File, Files, LayoutTemplate } from 'lucide-react';
import { useState } from 'react';

import { getEvacuationPlan } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { openedHere } from '@/app/opener';
import { FormDialogContent, ResponsiveFormDialog } from '@/components/form-dialog';
import { FieldMark } from '@/components/form-field';
import { LoadFailed } from '@/components/load-failed';
import { SearchInput } from '@/components/search-input';
import { useActiveClients } from '@/features/clients/use-active-clients';
import { commonFailure } from '@/lib/api-errors';

import { type PlanDefaults, planDefaults, startScene } from './plan-data';
import { readScene, usePlanStorage } from './plans-api';
import { usePlans } from './use-plans';

function ChooseClient({ select }: { select: (id: string) => void }) {
  const [q, setQ] = useState('');
  const clients = useActiveClients(q);
  return (
    <div className="grid gap-3">
      <SearchInput
        className="sm:max-w-none"
        value={q}
        onSearch={setQ}
        label="Caută client"
        placeholder="Nume, CUI sau localitate"
        testId="plan-client-search"
      />
      {clients.isError ? (
        <LoadFailed error={clients.error} onRetry={() => void clients.refetch()}>
          Nu am putut încărca lista clienților.
        </LoadFailed>
      ) : clients.isPending ? (
        <p>Se încarcă…</p>
      ) : (
        <div className="max-h-[42svh] divide-y divide-row-rule overflow-y-auto rounded-lg border bg-card">
          {clients.data.items.map((c) => (
            <button
              type="button"
              disabled={clients.isPlaceholderData}
              key={c.id}
              onClick={() => select(c.id)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-secondary focus-visible:bg-secondary disabled:opacity-60"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary">
                <Building2 className="size-4" />
              </span>
              <span className="grid flex-1 gap-0.5">
                <span className="text-sm font-medium">{c.legalName}</span>
                <span className="text-[13px] text-muted-foreground">
                  {[formatCui(c.cui, c.vatPayer), c.locality].filter(Boolean).join(' · ')}
                </span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </button>
          ))}
          {!clients.data.items.length && (
            <p className="p-5 text-sm">
              {q ? 'Niciun client găsit.' : 'Nu ai încă niciun client activ.'}
            </p>
          )}
          {clients.data.total > clients.data.items.length && (
            <p className="p-3 text-sm text-muted-foreground">
              Caută după nume sau CUI ca să restrângi lista.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const methods = [
  { id: 'blank', label: 'Plan gol', Icon: File },
  { id: 'model', label: 'Dintr-un model', Icon: LayoutTemplate },
  { id: 'copy', label: 'După un plan', Icon: Files },
] as const;
type StartMethod = (typeof methods)[number]['id'];
interface WizardProps {
  initialClient?: string;
  draft?: EvacuationPlanScene;
  close: () => void;
}

export function PlanWizard({ open, ...props }: WizardProps & { open: boolean }) {
  return (
    <ResponsiveFormDialog open={open} onClose={props.close}>
      {open && <WizardSteps {...props} />}
    </ResponsiveFormDialog>
  );
}

// One `FormDialogContent` for both steps: a second one would open the dialog afresh.
function WizardSteps({ initialClient, draft, close }: WizardProps) {
  const [client, setClient] = useState(initialClient);
  const { key, request } = useApi();
  const defaults = useQuery({
    queryKey: key(['evacuation-plan-defaults', client]),
    queryFn: ({ signal }) => planDefaults(client!, { ...request, signal }),
    enabled: !!client,
    staleTime: 0,
  });
  const data = client ? defaults.data : undefined;
  const ready = data && !defaults.isError && !data.archived && data.sites.length ? data : undefined;
  const plan = useNewPlan(ready, draft);
  const back = () => {
    plan.reset();
    setClient(undefined);
  };
  return (
    <FormDialogContent
      className="sm:max-w-[34rem]"
      title={client ? 'Unde se afișează planul?' : 'Alege clientul'}
      description={
        <>
          {draft ? 'Plan din editorul gratuit' : 'Plan de evacuare nou'} · Pasul {client ? 2 : 1}{' '}
          din 2
        </>
      }
      dirty={plan.dirty}
      saving={plan.busy}
      error={plan.error && <Notice variant="destructive">{plan.error}</Notice>}
      form={{
        onSubmit: (event) => {
          event.preventDefault();
          void plan.create();
        },
      }}
      footer={
        ready ? (
          <>
            <Button type="button" disabled={plan.busy} variant="bordered" onClick={back}>
              Înapoi
            </Button>
            <Button disabled={!plan.allowed || plan.busy} type="submit">
              {plan.busy ? 'Se creează…' : 'Deschide editorul'}
              <ChevronRight />
            </Button>
          </>
        ) : (
          <Button type="button" variant="bordered" onClick={client ? back : close}>
            {client ? 'Înapoi' : 'Anulează'}
          </Button>
        )
      }
    >
      {!client ? (
        <ChooseClient select={setClient} />
      ) : defaults.isError ? (
        <LoadFailed error={defaults.error} onRetry={() => void defaults.refetch()}>
          Nu am putut încărca datele clientului.
        </LoadFailed>
      ) : !data ? (
        <p>Se încarcă…</p>
      ) : data.archived ? (
        <p>Clientul este arhivat.</p>
      ) : !data.sites.length ? (
        <p className="text-sm">
          Pentru {data.companyName},{' '}
          <Link
            className="underline"
            to="/clienti/$clientId/detalii"
            params={{ clientId: client }}
            hash="puncte-de-lucru"
          >
            adaugă un punct de lucru
          </Link>{' '}
          cu activitate într-un spațiu fix.
        </p>
      ) : (
        <PlanFields data={data} draft={draft} plan={plan} back={back} />
      )}
    </FormDialogContent>
  );
}

function useNewPlan(data: PlanDefaults | undefined, draft: EvacuationPlanScene | undefined) {
  const { request } = useApi();
  const { save } = usePlanStorage();
  const navigate = useNavigate();
  const initialTitle = draft?.meta.levelTitle ?? '';
  const [title, setTitle] = useState(initialTitle);
  const [chosenSite, setSiteId] = useState('');
  const [method, setMethod] = useState<StartMethod>('blank');
  const [model, setModel] = useState<StarterTemplateId>('birou_parter');
  const [sourceId, setSourceId] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const siteId = data?.sites.length === 1 ? data.sites[0]!.id : chosenSite;
  const site = data?.sites.find((s) => s.id === siteId);
  const plans = usePlans(data?.clientId, Boolean(data) && !draft);
  const copies = plans.data?.items.filter((p) => p.workplaceId === siteId) ?? [];
  const copy = copies.find((p) => p.id === sourceId) ?? copies[0];
  const allowed = Boolean(site && title.trim() && (method !== 'copy' || copy));
  const dirty =
    title !== initialTitle ||
    chosenSite !== '' ||
    method !== 'blank' ||
    model !== 'birou_parter' ||
    sourceId !== '';

  function reset() {
    setTitle(initialTitle);
    setSiteId('');
    setMethod('blank');
    setModel('birou_parter');
    setSourceId('');
    setError(undefined);
  }

  async function create() {
    if (!data || !site || !allowed || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const source =
        draft ??
        (method === 'copy' && copy
          ? readScene((await getEvacuationPlan(copy.id, request)).plan.scene)
          : createStarterPlan(method === 'model' ? model : 'plan_gol'));
      const scene = startScene(source, data, site, title, !!draft);
      const plan = await save(
        { clientId: data.clientId, workplaceId: site.id, id: crypto.randomUUID(), version: 0 },
        scene
      );
      await navigate({
        to: '/planuri-de-evacuare/$planId',
        params: { planId: plan.id },
        state: openedHere,
      });
    } catch (cause) {
      setError(commonFailure(cause) || 'Nu am putut crea planul. Încearcă din nou.');
    } finally {
      setBusy(false);
    }
  }

  return {
    title,
    setTitle,
    siteId,
    setSiteId,
    site,
    method,
    setMethod,
    model,
    setModel,
    setSourceId,
    plans,
    copies,
    copy,
    error,
    busy,
    allowed,
    dirty,
    reset,
    create,
  };
}

function PlanFields({
  data,
  draft,
  plan,
  back,
}: {
  data: PlanDefaults;
  draft?: EvacuationPlanScene;
  plan: ReturnType<typeof useNewPlan>;
  back: () => void;
}) {
  const {
    title,
    setTitle,
    siteId,
    setSiteId,
    site,
    method,
    setMethod,
    model,
    setModel,
    setSourceId,
    plans,
    copies,
    copy,
    busy,
  } = plan;
  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-4 text-sm">
      <div className="flex items-center gap-2">
        <Building2 className="size-4 shrink-0" />
        <span className="font-semibold">{data.companyName}</span>
        <Button type="button" variant="link" size="sm" className="ml-auto" onClick={back}>
          Schimbă
        </Button>
      </div>
      <label className="grid min-w-0 gap-1.5">
        <span className="font-medium">
          Punct de lucru{data.sites.length > 1 && <FieldMark mark="required" />}
        </span>
        {data.sites.length === 1 ? (
          site?.name
        ) : (
          <NativeSelect
            className="w-full bg-card"
            value={siteId}
            required
            onChange={(event) => {
              setSiteId(event.target.value);
              setMethod('blank');
              setSourceId('');
            }}
          >
            <NativeSelectOption value="">Alege punctul de lucru</NativeSelectOption>
            {data.sites.map((s) => (
              <NativeSelectOption key={s.id} value={s.id}>
                {s.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
        {site && (
          <span className="text-[13px] text-muted-foreground">
            {[site.address, site.levels].filter(Boolean).join(' · ')}
          </span>
        )}
      </label>
      <label className="grid gap-1.5">
        <span className="font-medium">
          Nivel sau încăpere
          <FieldMark mark="required" />
        </span>
        <Input
          required
          maxLength={120}
          className="bg-card"
          placeholder="De exemplu, Parter sau Camera 104"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      {!draft && (
        <>
          <fieldset className="grid gap-2">
            <legend className="mb-2 font-medium">Cum începi?</legend>
            <div className="grid grid-cols-1 gap-2 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">
              {methods
                .filter((m) => m.id !== 'copy' || copies.length > 0)
                .map(({ id, label, Icon }) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={method === id}
                    onClick={() => setMethod(id)}
                    className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2.5 font-medium hover:bg-secondary aria-pressed:border-primary aria-pressed:bg-secondary aria-pressed:ring-1 aria-pressed:ring-primary sm:flex-col sm:py-4"
                  >
                    <Icon className="size-4" />
                    {label}
                  </button>
                ))}
            </div>
          </fieldset>
          {method === 'model' && (
            <label className="grid gap-1.5">
              Model
              <NativeSelect
                value={model}
                className="w-full bg-card"
                onChange={(e) => setModel(e.target.value as StarterTemplateId)}
              >
                {STARTER_TEMPLATE_LIST.filter((t) => t.id !== 'plan_gol').map((t) => (
                  <NativeSelectOption key={t.id} value={t.id}>
                    {t.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
          )}
          {method === 'copy' && copy && (
            <label className="grid gap-1.5">
              Plan de copiat
              <NativeSelect
                value={copy.id}
                className="w-full bg-card"
                onChange={(e) => setSourceId(e.target.value)}
              >
                {copies.map((r) => (
                  <NativeSelectOption key={r.id} value={r.id}>
                    {r.levelTitle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
          )}
          {plans.isError && (
            <LoadFailed onRetry={() => void plans.refetch()}>
              Nu am putut încărca planurile de copiat.
            </LoadFailed>
          )}
        </>
      )}
    </fieldset>
  );
}
