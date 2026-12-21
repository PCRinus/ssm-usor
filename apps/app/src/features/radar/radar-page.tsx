import { countOf, defaultPageSize, type RadarSettings } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { useIsMobile } from '@ssm-usor/ui/hooks/use-mobile';
import { cn } from '@ssm-usor/ui/lib/utils';
import { keepPreviousData } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import {
  Archive,
  List,
  Map as MapIcon,
  MapPin,
  Radar,
  SearchX,
  Settings2,
  Store,
} from 'lucide-react';
import { createContext, use, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  getListRadarQueryKey,
  getListRadarQueryOptions,
  type ListRadarParams,
  type RadarListResponse,
  useListRadar,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { createDataTableColumns } from '@/components/data-table/columns';
import { DataTable } from '@/components/data-table/data-table';
import { EmptyState } from '@/components/empty-state';
import { FilterTab, FilterTabs, ListCardHeader, ListCount } from '@/components/list-card-header';
import { AppliedFilters } from '@/components/list-filters/applied-filters';
import { ListFilters } from '@/components/list-filters/list-filters';
import { PendingCountLabel } from '@/components/list-filters/pending-count-label';
import type { ListFilterValues } from '@/components/list-filters/types';
import { listFilterSearch } from '@/components/list-filters/url';
import { useListSearch } from '@/components/list-filters/use-list-search';
import { LoadFailed } from '@/components/load-failed';
import { Masked } from '@/components/replay';
import { SearchInput } from '@/components/search-input';

import type { MapPoint } from './map/map-geometry';
import type { RadarMapCamera } from './map/radar-map';
import { RadarMapPanel } from './map/radar-map-panel';
import { markRadarListShown } from './radar-access';
import { useRadarActions } from './radar-actions';
import { RadarConsent } from './radar-consent';
import {
  radarFacets,
  type RadarFilterKey,
  radarFilterKeys,
  radarListFilters,
} from './radar-filters';
import { RadarRow, type RadarRowItem, type RadarRowProps } from './radar-row';
import { RadarZoneDialog } from './radar-zone-dialog';

const radarRoute = getRouteApi('/_authenticated/radar');

const organizationNoun = ['organizație', 'organizații'] as const;
const organizationCount = (count: number) => countOf(count, ...organizationNoun);

// Map and list side by side need this much room inside the card (ADR 049's canvas).
const splitWidth = 1000;

type RowContext = Omit<RadarRowProps, 'item' | 'selected' | 'state'> & {
  selectedCui: string | null;
  stateOf: (cui: string) => RadarRowProps['state'];
};

const RowContext = createContext<RowContext | null>(null);

function RowCell({ item }: { item: RadarRowItem }) {
  const context = use(RowContext)!;
  const { selectedCui, stateOf, ...rest } = context;
  return (
    <RadarRow {...rest} item={item} selected={selectedCui === item.cui} state={stateOf(item.cui)} />
  );
}

const helper = createDataTableColumns<RadarRowItem>();

const columns = helper.columns([
  helper.display({
    id: 'organization',
    header: 'Organizație și semnal',
    meta: {
      cellClassName: 'p-0 first:pl-0 last:pr-0',
      skeletonClassName: 'w-64 my-6 mx-5',
    },
    cell: ({ row }) => <RowCell item={row.original} />,
  }),
]);

const rowKey = (item: RadarRowItem) => item.cui;
const rowElementId = (item: RadarRowItem) => `radar-row-${item.cui}`;

// A callback ref: the card is replaced when the zone is first set, and the new one must be measured.
function useWidth() {
  const [element, ref] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [ref, width] as const;
}

function NoZone({ onSetUp }: { onSetUp: () => void }) {
  return (
    <section
      data-testid="radar-no-zone"
      className="rounded-xl border border-dashboard-panel-border bg-dashboard-panel px-4 py-10"
    >
      <div className="grid justify-items-center text-center">
        <Radar className="mb-4 size-8" aria-hidden="true" />
        <h2 className="text-base font-medium">Alege zona în care lucrezi.</h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed">
          Radar îți arată organizațiile din zona ta despre care a apărut un fapt public recent: cine
          angajează, cine s-a înființat sau a crescut, ce instituție a cumpărat servicii SSM sau SU.
          Începi cu județele în care lucrezi.
        </p>
        <Button className="mt-5" data-testid="radar-set-zone" onClick={onSetUp}>
          <MapPin aria-hidden="true" />
          Configurează zona
        </Button>
      </div>
    </section>
  );
}

export function RadarPage() {
  const search = radarRoute.useSearch();
  const navigate = radarRoute.useNavigate();
  const { page = 1, q, tab } = search;
  const ignored = tab === 'ignorate';
  const { request, ready, key } = useApi();
  const phone = useIsMobile();
  const [cardRef, cardWidth] = useWidth();
  const split = cardWidth >= splitWidth;
  const [view, setView] = useState<'list' | 'map'>('list');
  const [selectedCui, setSelectedCui] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ cui: string } | null>(null);
  const [zoneOpen, setZoneOpen] = useState(false);
  const camera = useRef<RadarMapCamera | null>(null);
  const actions = useRadarActions();

  const [settingsSeen, setSettingsSeen] = useState<RadarSettings | undefined>(undefined);
  const facets = useMemo(() => (ignored ? [] : radarFacets(settingsSeen)), [ignored, settingsSeen]);
  const listFilters = listFilterSearch({ keys: radarFilterKeys, facets, search });
  const filtered = listFilters.applied;
  const newFirmsOnly =
    listFilters.values.kinds?.length === 1 && listFilters.values.kinds[0] === 'firma_noua';
  const narrowed = filtered || Boolean(q);
  const base: ListRadarParams = {
    ...(ignored ? { dismissed: 'true' } : {}),
    ...(q ? { q } : {}),
    ...radarListFilters(listFilters.values),
  };
  // The first answer's `newSince`, sent back with every later request of the visit so that what is
  // new stays new while the owner looks. It stays out of the query keys: with it there, the first
  // page would be read twice, and the cache is dropped when the page is left.
  const [since, setSince] = useState<string | null>();
  const withSince = (asked: ListRadarParams): ListRadarParams =>
    since ? { ...asked, since } : asked;
  const params: ListRadarParams = { ...base, page, pageSize: defaultPageSize };
  const list = useListRadar(withSince(params), {
    request,
    query: {
      queryKey: key(getListRadarQueryKey(params)),
      enabled: ready,
      placeholderData: keepPreviousData,
    },
  });
  const data: RadarListResponse | undefined = list.data;
  const settings = data?.settings;
  if (settings && settings !== settingsSeen) setSettingsSeen(settings);
  if (since === undefined && data && list.isFetchedAfterMount && !list.isPlaceholderData)
    setSince(data.newSince);

  useEffect(() => {
    if (list.isSuccess && !ignored) markRadarListShown();
  }, [list.isSuccess, ignored]);

  const items = data?.items;
  const onPage = selectedCui ? items?.find((item) => item.cui === selectedCui) : undefined;
  const oneParams: ListRadarParams = { ...base, q: selectedCui ?? '', page: 1, pageSize: 5 };
  const elsewhere = useListRadar(withSince(oneParams), {
    request,
    query: {
      queryKey: key(getListRadarQueryKey(oneParams)),
      enabled: ready && Boolean(selectedCui) && Boolean(items) && !onPage,
    },
  });
  const selectedItem =
    onPage ?? elsewhere.data?.items.find((item) => item.cui === selectedCui) ?? undefined;

  const { changeQuery, changeFilters, onPageChange } = useListSearch({
    search,
    navigate,
    defaultSort: { sort: 'latest', order: 'desc' },
    searchOf: (values: ListFilterValues<RadarFilterKey>) =>
      listFilters.searchOf(values) as Pick<typeof search, RadarFilterKey>,
  });

  const pendingQuery = (pending: ListFilterValues<RadarFilterKey>) => {
    const counted: ListRadarParams = {
      ...(q ? { q } : {}),
      ...radarListFilters(listFilters.searchOf(pending)),
      page: 1,
      pageSize: 1,
    };
    return getListRadarQueryOptions(withSince(counted), {
      request,
      query: { queryKey: key(getListRadarQueryKey(counted)), enabled: ready },
    });
  };

  const points: MapPoint[] = useMemo(() => data?.points ?? [], [data?.points]);
  const names = useMemo(() => new Map(items?.map((item) => [item.cui, item.name])), [items]);

  const locate = (cui: string) => {
    setSelectedCui(cui);
    setReveal({ cui });
    if (!split) setView('map');
  };
  const pickOnMap = (cui: string) => {
    setSelectedCui(cui);
    if (split) {
      requestAnimationFrame(() =>
        document
          .getElementById(`radar-row-${cui}`)
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      );
    }
  };
  const showInList = () => {
    setView('list');
    const cui = selectedCui;
    if (cui) {
      requestAnimationFrame(() =>
        document.getElementById(`radar-row-${cui}`)?.scrollIntoView({ block: 'center' })
      );
    }
  };

  const rowContext: RowContext = {
    tab: ignored ? 'ignored' : 'seen',
    measured: Boolean(settings?.office),
    selectedCui,
    stateOf: actions.stateOf,
    onLocate: locate,
    onAdd: actions.add,
    onIgnore: (item) => {
      if (item.cui === selectedCui) setSelectedCui(null);
      actions.ignore(item);
    },
    onRestore: actions.restore,
  };

  const noZone = list.isSuccess && settings?.countyCodes.length === 0;
  const total = list.isSuccess && !list.isPlaceholderData ? data?.total : undefined;

  const mapPanel = settings && (
    <RadarMapPanel
      points={points}
      total={data?.total}
      office={settings.office}
      countyCodes={settings.countyCodes}
      maxKm={radarListFilters(listFilters.values).maxKm}
      selectedCui={selectedCui}
      reveal={reveal}
      nameOf={(cui) => names.get(cui)}
      onSelect={pickOnMap}
      camera={camera}
      phone={!split}
      height={split ? 'clamp(360px, calc(100dvh - 260px), 560px)' : 'clamp(280px, 52dvh, 420px)'}
    />
  );

  const selectedBlock = (title: string, action: React.ReactNode) =>
    selectedItem && (
      <section
        aria-label={title}
        data-testid="radar-selected"
        className="[--table-inset:--spacing(5)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border bg-table-head px-5 py-3 text-[13px] font-semibold text-table-head-foreground">
          <span>{title}</span>
          {action}
        </div>
        <RowContext value={rowContext}>
          <RowCell item={selectedItem} />
        </RowContext>
      </section>
    );

  const table = (
    <RowContext value={rowContext}>
      <DataTable
        testId="radar-table"
        rowTestId="radar-row"
        rowElementId={rowElementId}
        label="Organizațiile din Radar"
        columns={columns}
        data={items}
        rowKey={rowKey}
        onRowClick={(item) => item.position && locate(item.cui)}
        meta={data ?? { page, pageSize: defaultPageSize, total: 0 }}
        noun={organizationNoun}
        status={list.status}
        isFetching={list.isFetching}
        isPlaceholderData={list.isPlaceholderData}
        onPageChange={onPageChange}
        error={
          <LoadFailed
            error={list.error}
            testId="radar-error"
            retryTestId="radar-retry"
            busy={list.isFetching}
            onRetry={() => void list.refetch()}
          >
            Nu am putut încărca organizațiile din Radar. Încearcă din nou.
          </LoadFailed>
        }
        empty={
          narrowed ? (
            <EmptyState
              icon={SearchX}
              title="Nicio organizație nu se potrivește"
              data-testid="radar-empty-filtered"
              actions={
                <Button
                  variant="outline"
                  data-testid="radar-empty-clear"
                  onClick={() => (filtered ? changeFilters({}) : changeQuery(undefined))}
                >
                  {filtered ? 'Șterge filtrele' : 'Șterge căutarea'}
                </Button>
              }
            >
              {filtered ? (
                'Nicio organizație nu se potrivește filtrelor alese. Zona ta rămâne aceeași; schimbă sau șterge filtrele.'
              ) : (
                <>
                  Nicio organizație nu se potrivește căutării „<Masked>{q}</Masked>”. Caută după
                  nume sau CUI.
                </>
              )}
            </EmptyState>
          ) : ignored ? (
            <EmptyState icon={Archive} title="Nicio organizație ignorată" data-testid="radar-empty">
              Organizațiile pe care le ignori apar aici. Le poți readuce oricând în De văzut.
            </EmptyState>
          ) : (
            <EmptyState
              icon={Radar}
              title="Nicio organizație nouă în zona ta"
              data-testid="radar-empty"
              actions={
                <Button variant="secondary" onClick={() => setZoneOpen(true)}>
                  Modifică zona
                </Button>
              }
            >
              Când apare un semnal public în zona aleasă, îl vei găsi aici.
            </EmptyState>
          )
        }
      />
    </RowContext>
  );

  const listColumn = (
    <div id="radar-rezultate" className="min-w-0">
      {split &&
        selectedItem &&
        !onPage &&
        selectedBlock(
          'Organizația aleasă pe hartă',
          <Button
            variant="link"
            size="sm"
            className="text-foreground"
            onClick={() => setSelectedCui(null)}
          >
            Închide
          </Button>
        )}
      {table}
      {!ignored && <RadarConsent />}
    </div>
  );

  return (
    <div data-testid="radar-page" className="space-y-7">
      <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Radar</h1>
        {settings && !noZone && (
          <div className="flex flex-wrap gap-2">
            {!ignored && !settings.disabledKinds.includes('firma_noua') && (
              <Button
                variant={newFirmsOnly ? 'default' : 'outline'}
                className="max-sm:h-11 max-sm:grow"
                aria-pressed={newFirmsOnly}
                onClick={() =>
                  changeFilters({
                    ...listFilters.values,
                    kinds: newFirmsOnly ? [] : ['firma_noua'],
                  })
                }
              >
                <Store aria-hidden="true" />
                Firme noi
              </Button>
            )}
            <Button
              variant="secondary"
              className="max-sm:h-11 max-sm:grow"
              data-testid="radar-zone"
              onClick={() => setZoneOpen(true)}
            >
              <Settings2 aria-hidden="true" />
              Zona și sursele
            </Button>
          </div>
        )}
      </div>
      {noZone ? (
        <NoZone onSetUp={() => setZoneOpen(true)} />
      ) : (
        <div ref={cardRef} className="rounded-lg border bg-card">
          <ListCardHeader>
            <FilterTabs label="Organizațiile din Radar">
              <FilterTab
                to="/radar"
                search={{}}
                active={!ignored}
                replace
                resetScroll={false}
                data-testid="radar-tab-seen"
              >
                De văzut
              </FilterTab>
              <FilterTab
                to="/radar"
                search={{ tab: 'ignorate' }}
                active={ignored}
                replace
                resetScroll={false}
                data-testid="radar-tab-ignored"
              >
                Ignorate
              </FilterTab>
            </FilterTabs>
            <div className="order-last flex w-full gap-2 md:order-none md:w-auto md:max-w-2xl md:grow">
              <SearchInput
                value={q}
                onSearch={changeQuery}
                placeholder={phone ? 'Nume sau CUI' : 'Caută după nume sau CUI'}
                label="Caută în Radar"
                testId="radar-search"
              />
              {!ignored && (
                <ListFilters
                  facets={facets}
                  values={listFilters.values}
                  onChange={changeFilters}
                  total={total}
                  applyLabel={(pending) => (
                    <PendingCountLabel query={pendingQuery(pending)} noun={organizationCount} />
                  )}
                  countLabel={organizationCount}
                  testId="radar-filters"
                />
              )}
            </div>
            {list.isSuccess && (
              <ListCount testId="radar-count">{organizationCount(data?.total ?? 0)}</ListCount>
            )}
          </ListCardHeader>
          {!ignored && (
            <AppliedFilters
              facets={facets}
              values={listFilters.values}
              onChange={changeFilters}
              testId="radar-applied-filters"
            />
          )}
          {split ? (
            <div className="grid grid-cols-[minmax(400px,2fr)_1px_minmax(0,3fr)]">
              <div className="sticky top-20 self-start">{mapPanel}</div>
              <div className="bg-border" />
              {listColumn}
            </div>
          ) : (
            <>
              <div
                role="group"
                aria-label="Arată rezultatele ca"
                className="mx-4 my-3 grid grid-cols-2 gap-0.5 rounded-xl bg-secondary p-[3px]"
              >
                {(
                  [
                    ['list', 'Listă', List],
                    ['map', 'Hartă', MapIcon],
                  ] as const
                ).map(([value, label, Icon]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={view === value}
                    data-testid={`radar-view-${value}`}
                    className={cn(
                      'flex h-[38px] items-center justify-center gap-2 rounded-[9px] text-sm font-medium',
                      view === value
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-table-head-foreground'
                    )}
                    onClick={() => (value === 'list' ? showInList() : setView('map'))}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
              {view === 'map' ? (
                <div className="border-t">
                  {mapPanel}
                  {selectedBlock(
                    'Organizația aleasă pe hartă',
                    <Button
                      variant="link"
                      size="sm"
                      className="text-foreground"
                      onClick={showInList}
                    >
                      <List aria-hidden="true" />
                      Arată în listă
                    </Button>
                  )}
                  {!ignored && <RadarConsent />}
                </div>
              ) : (
                <div className="border-t">{listColumn}</div>
              )}
            </>
          )}
        </div>
      )}
      {settings && (
        <RadarZoneDialog open={zoneOpen} settings={settings} onClose={() => setZoneOpen(false)} />
      )}
    </div>
  );
}
