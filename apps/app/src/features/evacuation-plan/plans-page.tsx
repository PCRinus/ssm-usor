import { countOf } from '@ssm-usor/contracts';
import { buildPosterPages, parseEvacuationPlan, PosterPreviewSvg } from '@ssm-usor/evacuation-plan';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ssm-usor/ui/components/table';
import { getRouteApi, Link } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Download,
  FileText,
  Map as MapIcon,
  MapPin,
  Pencil,
  Plus,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import {
  type EvacuationPlanListResponseItemsItem as Summary,
  getGetEvacuationPlanQueryKey,
  useGetEvacuationPlan,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { openedHere } from '@/app/opener';
import { EmptyState } from '@/components/empty-state';
import { ListCardHeader, ListCount } from '@/components/list-card-header';
import { AppliedFilters } from '@/components/list-filters/applied-filters';
import { ListFilters } from '@/components/list-filters/list-filters';
import type { ListFilterFacet, ListFilterValues } from '@/components/list-filters/types';
import { useListSearch } from '@/components/list-filters/use-list-search';
import { LoadFailed } from '@/components/load-failed';
import { Pager } from '@/components/pager';
import { SearchInput } from '@/components/search-input';
import { useMe } from '@/features/account/use-me';
import { formatDay } from '@/lib/dates';
import { normalizeSearch } from '@/lib/normalize-search';

import { loadStoredEvacuationPlanDraft } from './draft-storage';
import { PlanWizard } from './plan-wizard';
import { downloadPosters } from './plans-api';
import { usePlans } from './use-plans';

const route = getRouteApi('/_authenticated/planuri-de-evacuare/');
const pageSize = 10;
type Filter = 'client' | 'workplace' | 'format';
const count = (n: number) => countOf(n, 'plan', 'planuri');
const initialLimit = 6;

function options(map: Map<string, string>) {
  return Array.from(map, ([value, label]) => ({ value, label })).sort((a, b) =>
    a.label.localeCompare(b.label, 'ro')
  );
}

function planFilters(items: Summary[]) {
  const clients = new Map(items.map((p) => [p.clientId, p.clientName]));
  const clientOptions = options(clients);
  return ({ client, workplace, format }: ListFilterValues<Filter>) => {
    const selected = new Set(client);
    const sites = new Map<string, string>();
    if (selected.size) {
      for (const p of items) {
        if (selected.has(p.clientId))
          sites.set(
            p.workplaceId,
            [selected.size > 1 ? p.clientName : null, p.workplaceName, p.locality]
              .filter(Boolean)
              .join(' · ')
          );
      }
    }
    const facets: ListFilterFacet<Filter>[] = [
      {
        key: 'client',
        icon: Building2,
        label: 'Client',
        column: 'left',
        options: clientOptions,
        search:
          clients.size > initialLimit
            ? { placeholder: 'Caută clientul', addLabel: 'Alege un client', initialLimit }
            : undefined,
      },
    ];
    if (sites.size !== 1) {
      facets.push({
        key: 'workplace',
        icon: MapPin,
        label: 'Punct de lucru',
        column: 'right',
        disabledReason: !sites.size ? 'Alege mai întâi un client.' : undefined,
        options: options(sites),
        search:
          sites.size > initialLimit
            ? {
                placeholder: 'Caută punctul de lucru',
                addLabel: 'Alege un punct de lucru',
                initialLimit,
              }
            : undefined,
      });
    }
    facets.push({
      key: 'format',
      icon: FileText,
      label: 'Format',
      column: 'left',
      options: ['A3', 'A4'].map((label) => ({ label, value: label })),
    });
    const valid = sites.size > 1 ? workplace?.filter((id) => sites.has(id)) : undefined;
    return { facets, values: { client, format, workplace: valid?.length ? valid : undefined } };
  };
}

const THUMBNAIL_STALE_TIME_MS = 5 * 60 * 1000;

function Thumbnail({ plan }: { plan: Summary }) {
  const { key, request, ready } = useApi();
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (visible || !node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, visible]);

  const drawing = useGetEvacuationPlan(plan.id, {
    request,
    query: {
      queryKey: key(getGetEvacuationPlanQueryKey(plan.id)),
      enabled: ready && visible,
      staleTime: THUMBNAIL_STALE_TIME_MS,
      retry: false,
    },
  });
  const page = useMemo(() => {
    if (!drawing.data) return;
    const parsed = parseEvacuationPlan(drawing.data.plan.scene);
    if (parsed.ok) return buildPosterPages(parsed.data, { maxPostingPoints: 1 })[0];
  }, [drawing.data]);
  return (
    <span
      ref={setNode}
      aria-hidden="true"
      data-testid="plan-thumbnail"
      className="grid h-10 w-14 shrink-0 place-items-center sm:h-14 sm:w-20"
    >
      {page ? (
        <PosterPreviewSvg page={page} className="size-full" />
      ) : (
        <MapIcon className="size-5 text-muted-foreground" />
      )}
    </span>
  );
}
function PlanRow({ plan, readOnly }: { plan: Summary; readOnly: boolean }) {
  const { request } = useApi();
  const [busy, setBusy] = useState(false);
  const editable = plan.editable && !readOnly;
  const props = {
    to: '/planuri-de-evacuare/$planId',
    params: { planId: plan.id },
    state: openedHere,
  } as const;
  const title = (
    <>
      <Thumbnail plan={plan} />
      <span className="whitespace-normal">{plan.levelTitle || 'Plan fără titlu'}</span>
    </>
  );
  const titleClass = 'flex min-w-36 items-center gap-3 text-left font-medium sm:min-w-48';
  return (
    <TableRow>
      <TableCell>
        {editable ? (
          <Link {...props} className={titleClass + ' hover:underline'}>
            {title}
          </Link>
        ) : (
          <div className={titleClass}>{title}</div>
        )}
      </TableCell>
      <TableCell>
        <div className="grid min-w-40 gap-0.5 whitespace-normal">
          <Link
            to="/clienti/$clientId/documente-su"
            params={{ clientId: plan.clientId }}
            state={openedHere}
            className="hover:underline"
          >
            {plan.clientName}
          </Link>
          <span className="text-[13px] text-muted-foreground">
            {plan.workplaceName}
            {plan.archived ? ' · Arhivat' : ''}
          </span>
        </div>
      </TableCell>
      <TableCell>{plan.postingPoints}</TableCell>
      <TableCell className="whitespace-nowrap">{formatDay(plan.updatedAt)}</TableCell>
      <TableCell>
        <div className="flex justify-end gap-2">
          {editable && (
            <Button variant="secondary" size="sm" asChild>
              <Link {...props}>
                <Pencil />
                Editează
              </Link>
            </Button>
          )}
          <Button
            variant="secondary"
            size="icon-sm"
            aria-label={`Descarcă PDF pentru ${plan.levelTitle}`}
            title="Descarcă PDF"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await downloadPosters(plan, request);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Download />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

export function EvacuationPlansPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const request = usePlans();
  const me = useMe();
  const readOnly = me.data?.subscription?.access === 'read_only';
  const [draft] = useState(() => (search.draft ? loadStoredEvacuationPlanDraft() : null));
  const [wizard, setWizard] = useState(!!search.add || !!draft?.hasSavedDraft);
  const [fromPublic, setFromPublic] = useState(!!draft?.hasSavedDraft);
  const { q, client, workplace, format } = search;
  const items = request.data?.items ?? [];
  const resolveFilters = useMemo(() => planFilters(request.data?.items ?? []), [request.data]);
  const { facets, values: filters } = useMemo(
    () => resolveFilters({ client, workplace, format }),
    [resolveFilters, client, workplace, format]
  );
  const pruned = request.isSuccess && workplace?.length !== filters.workplace?.length;
  useEffect(() => {
    if (search.draft || search.add || pruned)
      void navigate({
        search: (prev) => ({
          ...prev,
          draft: undefined,
          add: undefined,
          workplace: pruned ? filters.workplace?.slice() : prev.workplace,
        }),
        replace: true,
      });
  }, [navigate, search.draft, search.add, pruned, filters.workplace]);
  const { changeQuery, changeFilters, onSortChange, onPageChange } = useListSearch<
    typeof search,
    Filter
  >({
    search,
    navigate,
    defaultSort: { sort: 'updatedAt', order: 'desc' },
    searchOf: (values) => ({
      client: values.client?.slice(),
      workplace: resolveFilters(values).values.workplace?.slice(),
      format: values.format?.filter((v): v is 'A3' | 'A4' => v === 'A3' || v === 'A4'),
    }),
  });
  const term = normalizeSearch(q ?? '');
  const list = (v: ListFilterValues<Filter>) =>
    items.filter(
      (p) =>
        (!v.client?.length || v.client.includes(p.clientId)) &&
        (!v.workplace?.length || v.workplace.includes(p.workplaceId)) &&
        (!v.format?.length || v.format.includes(p.paperFormat.slice(0, 2))) &&
        normalizeSearch(
          (v.client?.length
            ? [p.clientName, p.levelTitle, p.workplaceName, p.locality]
            : [p.clientName, p.levelTitle]
          ).join(' ')
        ).includes(term)
    );
  const filtered = list(filters);
  const asc = search.order === 'asc';
  if (asc) filtered.reverse();
  const total = filtered.length;
  const page = Math.min(search.page ?? 1, Math.max(1, Math.ceil(total / pageSize)));
  const clientCount = new Set(filtered.map((p) => p.clientId)).size;
  const add = !readOnly && (
    <Button className="max-sm:w-full" onClick={() => setWizard(true)}>
      <Plus />
      Adaugă plan
    </Button>
  );
  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Planuri de evacuare</h1>
        {items.length > 0 && add}
      </div>
      {draft && !draft.hasSavedDraft && (
        <Notice variant="warning">Nu am găsit schița salvată în acest browser.</Notice>
      )}
      {request.isPending ? (
        <Skeleton className="h-52" />
      ) : request.isError ? (
        <LoadFailed error={request.error} onRetry={() => void request.refetch()}>
          Nu am putut încărca planurile.
        </LoadFailed>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          {!items.length ? (
            <EmptyState
              className="p-10"
              icon={MapIcon}
              title="Niciun plan de evacuare"
              actions={add}
            >
              Aici găsești planurile tuturor clienților. Începe cu un nivel sau o încăpere.
            </EmptyState>
          ) : (
            <>
              <ListCardHeader>
                <div className="flex w-full items-center gap-2 md:max-w-2xl md:flex-1">
                  <SearchInput
                    value={q}
                    onSearch={changeQuery}
                    label={
                      client?.length
                        ? 'Caută după plan, client, punct de lucru sau localitate'
                        : 'Caută după plan sau client'
                    }
                    placeholder={client?.length ? 'Plan sau locație' : 'Plan sau client'}
                    testId="plans-search"
                  />
                  <ListFilters
                    facets={facets}
                    resolveDraft={resolveFilters}
                    values={filters}
                    onChange={changeFilters}
                    total={total}
                    countLabel={count}
                    applyLabel={(v) => 'Arată ' + count(list(v).length)}
                    testId="plans-filters"
                  />
                </div>
                <ListCount testId="plans-total">
                  {count(total)} · {countOf(clientCount, 'client', 'clienți')}
                </ListCount>
              </ListCardHeader>
              <AppliedFilters
                facets={facets}
                values={filters}
                onChange={changeFilters}
                testId="plans-applied"
              />
              {!total ? (
                <EmptyState
                  className="p-10"
                  icon={Search}
                  title="Niciun plan găsit"
                  actions={
                    <Button
                      variant="bordered"
                      onClick={() => void navigate({ search: {}, replace: true })}
                    >
                      Șterge filtrele
                    </Button>
                  }
                >
                  Încearcă alt nume sau schimbă filtrele.
                </EmptyState>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Plan</TableHead>
                      <TableHead>Client și punct de lucru</TableHead>
                      <TableHead>Afișe</TableHead>
                      <TableHead aria-sort={asc ? 'ascending' : 'descending'}>
                        <button
                          className="inline-flex items-center gap-1.5"
                          onClick={() =>
                            onSortChange({ sort: 'updatedAt', order: asc ? 'desc' : 'asc' })
                          }
                        >
                          Ultima modificare
                          {asc ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}
                        </button>
                      </TableHead>
                      <TableHead className="text-right">Acțiuni</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.slice((page - 1) * pageSize, page * pageSize).map((plan) => (
                      <PlanRow key={plan.id} plan={plan} readOnly={readOnly} />
                    ))}
                  </TableBody>
                </Table>
              )}
              {total > pageSize && (
                <Pager
                  noun={['plan', 'planuri']}
                  meta={{ total, page, pageSize }}
                  onPage={onPageChange}
                />
              )}
            </>
          )}
        </div>
      )}
      {wizard && !readOnly && (
        <PlanWizard
          initialClient={client?.length === 1 ? client[0] : undefined}
          draft={fromPublic ? draft?.plan : undefined}
          close={() => {
            setWizard(false);
            setFromPublic(false);
            if (
              request.isSuccess &&
              client?.length === 1 &&
              !items.some((p) => p.clientId === client[0])
            ) {
              changeFilters({ ...filters, client: undefined });
            }
          }}
        />
      )}
    </div>
  );
}
