import {
  countOf,
  formatCui,
  formatEmployeeName,
  listSearchMaxLength,
  searchGroupLimit,
  searchMinLength,
  searchTerms,
} from '@ssm-usor/contracts';
import { Badge } from '@ssm-usor/ui/components/badge';
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@ssm-usor/ui/components/command';
import { Dialog, DialogContent, DialogTitle } from '@ssm-usor/ui/components/dialog';
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from '@ssm-usor/ui/components/drawer';
import { useIsMobile } from '@ssm-usor/ui/hooks/use-mobile';
import { cn } from '@ssm-usor/ui/lib/utils';
import { keepPreviousData } from '@tanstack/react-query';
import { useMatch, useNavigate } from '@tanstack/react-router';
import {
  BookOpenText,
  Briefcase,
  ChevronRight,
  ExternalLink,
  Handshake,
  type LucideIcon,
  UserRound,
} from 'lucide-react';
import { Fragment, type ReactNode, useEffect, useState } from 'react';

import {
  getSearchRecordsQueryKey,
  type SearchResponseClientsItemsItem,
  type SearchResponseEmployeesItemsItem,
  type SearchResponseOffersItemsItem,
  useSearchRecords,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { replayMask } from '@/app/observability/replay-masking';
import { useMe } from '@/features/account/use-me';
import {
  captureHelpArticleOpened,
  captureHelpOpened,
  helpHref,
  helpTarget,
  openHelpTab,
  openHelpUrl,
} from '@/lib/help';

import { captureSearchResultOpened } from './analytics';
import { type HelpResult, matchHelp } from './help-search';
import { matchStaticItems } from './match';
import { type Access, buildPagesRegistry, resolvePageRef, type SearchPage } from './pages-registry';
import {
  readRecentItems,
  type RecentItem,
  recentKey,
  saveRecentItems,
  withRecentItem,
} from './recents';

const searchDebounceMs = 200;

function asksServer(term: string) {
  return term.length >= searchMinLength && searchTerms(term).length > 0;
}

function clientLine(hit: SearchResponseClientsItemsItem) {
  return [
    `CUI ${formatCui(hit.cui, hit.vatPayer)}`,
    hit.locality,
    countOf(hit.currentEmployeeCount, 'lucrător', 'lucrători'),
  ]
    .filter(Boolean)
    .join(' · ');
}

function offerLine(hit: SearchResponseOffersItemsItem) {
  return [`CUI ${formatCui(hit.cui, hit.vatPayer)}`, hit.locality].filter(Boolean).join(' · ');
}

function employeeLine(hit: SearchResponseEmployeesItemsItem) {
  return [hit.clientLegalName, hit.jobTitle].filter(Boolean).join(' · ');
}

function StateLabel({ children }: { children: string }) {
  return (
    <Badge variant="outline" className="bg-card text-muted-foreground">
      {children}
    </Badge>
  );
}

function ResultRow({
  value,
  icon: Icon,
  title,
  line,
  labels,
  masked = false,
  external = false,
  testId,
  onSelect,
}: {
  value: string;
  icon: LucideIcon;
  title: string;
  line?: string;
  labels?: ReactNode;
  masked?: boolean;
  external?: boolean;
  testId: string;
  onSelect: () => void;
}) {
  return (
    <CommandItem
      value={value}
      data-testid={testId}
      onSelect={onSelect}
      className="group cursor-pointer gap-3 rounded-lg p-2"
    >
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary group-data-[selected=true]:bg-card"
      >
        <Icon className="size-4 text-section-tab-foreground" />
      </span>
      <span className="grid min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span
            className="truncate text-sm leading-5 font-medium text-foreground"
            {...(masked ? replayMask : {})}
          >
            {title}
          </span>
          {labels}
        </span>
        {line && (
          <span
            className="truncate text-[13px] leading-[18px] text-muted-foreground tabular-nums"
            {...(masked ? replayMask : {})}
          >
            {line}
          </span>
        )}
      </span>
      {external && <ExternalLink aria-hidden="true" className="size-3.5 text-muted-foreground" />}
    </CommandItem>
  );
}

function MoreRow({
  list,
  term,
  testId,
  onSelect,
}: {
  list: string;
  term: string;
  testId: string;
  onSelect: () => void;
}) {
  return (
    <CommandItem
      value={testId}
      data-testid={testId}
      onSelect={onSelect}
      className="cursor-pointer gap-1 rounded-lg py-2 pr-2 pl-[52px] text-[13px] font-medium text-foreground"
    >
      <span className="truncate">
        Caută „<span {...replayMask}>{term}</span>” în lista de {list}
      </span>
      <ChevronRight aria-hidden="true" className="size-3.5 text-foreground" />
    </CommandItem>
  );
}

function Key({ children }: { children: string }) {
  return (
    <kbd className="inline-grid h-5 min-w-5 place-items-center rounded-[5px] bg-secondary px-1.5 font-sans text-[11px] font-semibold text-section-tab-foreground">
      {children}
    </kbd>
  );
}

const recordIcons = { client: Briefcase, offer: Handshake, employee: UserRound } as const;

interface RecentRow {
  item: RecentItem;
  icon: LucideIcon;
  title: string;
  line?: string;
  open: () => void;
}

function useCurrentRecords() {
  const client = useMatch({ from: '/_authenticated/clienti/$clientId', shouldThrow: false });
  const worker = useMatch({
    from: '/_authenticated/clienti/$clientId/angajati/$employeeId',
    shouldThrow: false,
  });
  return {
    client: client && { id: client.params.clientId, name: client.loaderData?.crumb },
    worker: worker && {
      clientId: worker.params.clientId,
      id: worker.params.employeeId,
      name: worker.loaderData?.crumb,
    },
  };
}

export function SearchBox({
  open,
  onOpenChange,
  userId,
  access,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string | undefined;
  access: Access;
}) {
  const phone = useIsMobile();
  // Each opening starts with an empty box, while the closing one keeps its rows as it fades.
  const [opening, setOpening] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening((count) => count + 1);
  }

  const [recents, setRecents] = useState<RecentItem[]>(() =>
    userId ? readRecentItems(userId) : []
  );
  const [recentsOf, setRecentsOf] = useState(userId);
  if (userId !== recentsOf) {
    setRecentsOf(userId);
    setRecents(userId ? readRecentItems(userId) : []);
  }

  function remember(item: RecentItem) {
    const next = withRecentItem(recents, item);
    setRecents(next);
    if (userId) saveRecentItems(userId, next);
  }

  const body = (
    <SearchBody
      key={opening}
      phone={phone}
      access={access}
      recents={recents}
      onRemember={remember}
      onClose={() => onOpenChange(false)}
    />
  );

  if (phone) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent data-testid="search-box" className="bg-card">
          <DrawerTitle className="sr-only">Caută în aplicație</DrawerTitle>
          {body}
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="search-box"
        showCloseButton={false}
        aria-describedby={undefined}
        className="top-24 flex max-h-[calc(100svh-8rem)] translate-y-0 flex-col gap-0 overflow-hidden rounded-xl bg-card p-0 sm:max-w-[640px]"
      >
        <DialogTitle className="sr-only">Caută în aplicație</DialogTitle>
        {body}
      </DialogContent>
    </Dialog>
  );
}

function SearchBody({
  phone,
  access: memberAccess,
  recents,
  onRemember,
  onClose,
}: {
  phone: boolean;
  access: Access;
  recents: RecentItem[];
  onRemember: (item: RecentItem) => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { request, ready, key } = useApi();
  const current = useCurrentRecords();
  const me = useMe();
  const access = {
    ...memberAccess,
    impersonating: memberAccess.impersonating ?? (!me.isSuccess || Boolean(me.data.impersonation)),
  };

  const [query, setQuery] = useState('');
  const term = query.trim();
  const asked = asksServer(term) ? term : '';
  const [requested, setRequested] = useState('');
  function type(next: string) {
    setQuery(next);
    // Records of an earlier term would stand above the pages of the new one, first and selected.
    if (!asksServer(next.trim())) setRequested('');
  }
  useEffect(() => {
    if (!asked) return;
    const timer = setTimeout(() => setRequested(asked), searchDebounceMs);
    return () => clearTimeout(timer);
  }, [asked]);

  const records = useSearchRecords(
    { q: requested },
    {
      request,
      query: {
        queryKey: key(getSearchRecordsQueryKey({ q: requested })),
        enabled: ready && asked !== '' && requested !== '',
        placeholderData: requested ? keepPreviousData : undefined,
      },
    }
  );
  const found = asked ? records.data : undefined;
  const clients = found?.clients.items ?? [];
  const offers = access.isOwner ? (found?.offers.items ?? []) : [];
  const employees = found?.employees.items ?? [];

  const pages = term
    ? matchStaticItems(buildPagesRegistry({ ...access, ...current }), term, searchGroupLimit)
    : [];
  const help = term ? matchHelp(term) : [];

  const shownRecents = term
    ? []
    : recents.flatMap((item): RecentRow[] => {
        if (item.kind === 'page') {
          const page = resolvePageRef(item.ref, access);
          if (!page) return [];
          const link = page.link;
          return [
            {
              item,
              icon: page.icon,
              title: page.label,
              line: page.context,
              open: () => void navigate(link),
            },
          ];
        }
        if (item.kind === 'offer' && !access.isOwner) return [];
        const open =
          item.kind === 'client'
            ? () => openClient(item.id)
            : item.kind === 'offer'
              ? () => openOffer(item.id)
              : () => openEmployee(item.clientId, item.id);
        return [
          { item, icon: recordIcons[item.kind], title: item.title, line: item.subtitle, open },
        ];
      });

  function go(kind: Parameters<typeof captureSearchResultOpened>[0], open: () => void) {
    captureSearchResultOpened(kind);
    onClose();
    open();
  }

  function openClient(id: string) {
    void navigate({ to: '/clienti/$clientId', params: { clientId: id } });
  }
  function openOffer(id: string) {
    void navigate({ to: '/oferte/$leadId', params: { leadId: id } });
  }
  function openEmployee(clientId: string, id: string) {
    void navigate({
      to: '/clienti/$clientId/angajati/$employeeId',
      params: { clientId, employeeId: id },
    });
  }
  function openPage(page: SearchPage) {
    onRemember({ kind: 'page', ref: page.ref });
    void navigate(page.link);
  }
  function openHelp(result: HelpResult) {
    if (result.topic) captureHelpOpened(result.topic);
    else captureHelpArticleOpened(new URL(result.href).pathname);
    openHelpUrl(result.href);
  }
  const groups: { id: string; heading: string; rows: ReactNode[] }[] = [];
  const values: string[] = [];
  function row(value: string, node: ReactNode) {
    values.push(value);
    return <Fragment key={value}>{node}</Fragment>;
  }

  if (shownRecents.length > 0) {
    groups.push({
      id: 'recent',
      heading: 'Deschise recent',
      rows: shownRecents.map((recent) => {
        const value = `recent:${recentKey(recent.item)}`;
        return row(
          value,
          <ResultRow
            value={value}
            testId="search-recent"
            icon={recent.icon}
            title={recent.title}
            line={recent.line}
            masked={
              recent.item.kind === 'employee' ||
              (recent.item.kind === 'page' && recent.item.ref.scope === 'worker')
            }
            onSelect={() =>
              go(recent.item.kind, () => {
                onRemember(recent.item);
                recent.open();
              })
            }
          />
        );
      }),
    });
  }

  if (clients.length > 0) {
    groups.push({
      id: 'clients',
      heading: 'Clienți',
      rows: [
        ...clients.map((hit) =>
          row(
            `client:${hit.id}`,
            <ResultRow
              value={`client:${hit.id}`}
              testId="search-client"
              icon={Briefcase}
              title={hit.legalName}
              line={clientLine(hit)}
              labels={hit.archived && <StateLabel>Arhivat</StateLabel>}
              onSelect={() =>
                go('client', () => {
                  onRemember({
                    kind: 'client',
                    id: hit.id,
                    title: hit.legalName,
                    subtitle: clientLine(hit),
                  });
                  openClient(hit.id);
                })
              }
            />
          )
        ),
        ...(found?.clients.more
          ? [
              row(
                'search-more-clients',
                <MoreRow
                  list="clienți"
                  term={asked}
                  testId="search-more-clients"
                  onSelect={() =>
                    go('more', () => void navigate({ to: '/clienti', search: { q: asked } }))
                  }
                />
              ),
            ]
          : []),
      ],
    });
  }

  if (offers.length > 0) {
    groups.push({
      id: 'offers',
      heading: 'Oferte',
      rows: [
        ...offers.map((hit) =>
          row(
            `offer:${hit.id}`,
            <ResultRow
              value={`offer:${hit.id}`}
              testId="search-offer"
              icon={Handshake}
              title={hit.legalName}
              line={offerLine(hit)}
              labels={hit.archived && <StateLabel>Arhivată</StateLabel>}
              onSelect={() =>
                go('offer', () => {
                  onRemember({
                    kind: 'offer',
                    id: hit.id,
                    title: hit.legalName,
                    subtitle: offerLine(hit),
                  });
                  openOffer(hit.id);
                })
              }
            />
          )
        ),
        ...(found?.offers.more
          ? [
              row(
                'search-more-offers',
                <MoreRow
                  list="oferte"
                  term={asked}
                  testId="search-more-offers"
                  onSelect={() =>
                    go('more', () => void navigate({ to: '/oferte', search: { q: asked } }))
                  }
                />
              ),
            ]
          : []),
      ],
    });
  }

  if (employees.length > 0) {
    groups.push({
      id: 'employees',
      heading: 'Lucrători',
      rows: [
        ...employees.map((hit) =>
          row(
            `employee:${hit.id}`,
            <ResultRow
              value={`employee:${hit.id}`}
              testId="search-employee"
              icon={UserRound}
              title={formatEmployeeName(hit)}
              line={employeeLine(hit)}
              masked
              labels={
                <>
                  {hit.former && <StateLabel>Fost lucrător</StateLabel>}
                  {hit.clientArchived && <StateLabel>Client arhivat</StateLabel>}
                </>
              }
              onSelect={() =>
                go('employee', () => {
                  onRemember({
                    kind: 'employee',
                    id: hit.id,
                    clientId: hit.clientId,
                    title: formatEmployeeName(hit),
                    subtitle: employeeLine(hit),
                  });
                  openEmployee(hit.clientId, hit.id);
                })
              }
            />
          )
        ),
        ...(found?.employees.more
          ? [
              row(
                'search-more-employees',
                <MoreRow
                  list="lucrători"
                  term={asked}
                  testId="search-more-employees"
                  onSelect={() =>
                    go('more', () => void navigate({ to: '/angajati', search: { q: asked } }))
                  }
                />
              ),
            ]
          : []),
      ],
    });
  }

  if (pages.length > 0) {
    groups.push({
      id: 'pages',
      heading: 'Pagini',
      rows: pages.map((page) =>
        row(
          page.id,
          <ResultRow
            value={page.id}
            testId="search-page"
            masked={page.ref.scope === 'worker'}
            icon={page.icon}
            title={page.label}
            line={page.context}
            onSelect={() => go('page', () => openPage(page))}
          />
        )
      ),
    });
  }

  if (help.length > 0) {
    groups.push({
      id: 'help',
      heading: 'Ajutor',
      rows: help.map((result) =>
        row(
          result.id,
          <ResultRow
            value={result.id}
            testId="search-help"
            icon={BookOpenText}
            title={result.label}
            line={result.context}
            external
            onSelect={() => go('help', () => openHelp(result))}
          />
        )
      ),
    });
  }

  // cmdk keeps its selection on a row that is still listed, so records arriving above the pages
  // would leave Enter on a page; a new set of rows selects its first one again.
  const rowsKey = values.join('\n');
  const [selection, setSelection] = useState({ rowsKey, value: values[0] ?? '' });
  if (selection.rowsKey !== rowsKey) setSelection({ rowsKey, value: values[0] ?? '' });

  const waiting = asked !== '' && !records.isError && (requested !== asked || records.isFetching);
  const nothing = term !== '' && groups.length === 0 && !waiting && !records.isError;
  const helpHome = helpHref();

  return (
    <Command
      shouldFilter={false}
      vimBindings={false}
      loop
      value={selection.value}
      onValueChange={(value) => setSelection({ rowsKey, value })}
      className="min-h-0 flex-1 rounded-none bg-card text-foreground"
    >
      {phone ? (
        <div className="flex shrink-0 items-center gap-1 border-b py-2.5 pr-1.5 pl-4">
          <CommandInput
            data-testid="search-input"
            placeholder="Caută clienți, lucrători…"
            value={query}
            maxLength={listSearchMaxLength}
            autoFocus
            onValueChange={type}
            wrapperClassName="h-11 min-w-0 flex-1 rounded-[10px] border border-input bg-card px-3 [&>svg]:size-[18px] [&>svg]:text-muted-foreground [&>svg]:opacity-100"
            className="h-full text-base"
          />
          <DrawerClose
            data-testid="search-close"
            className="h-11 shrink-0 rounded-[10px] px-2.5 text-[15px] font-medium text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            Închide
          </DrawerClose>
        </div>
      ) : (
        <CommandInput
          data-testid="search-input"
          placeholder="Caută clienți, lucrători, pagini…"
          value={query}
          maxLength={listSearchMaxLength}
          autoFocus
          onValueChange={type}
          wrapperClassName="h-14 shrink-0 gap-2.5 border-border px-4 [&>svg]:size-[18px] [&>svg]:text-muted-foreground [&>svg]:opacity-100"
          className="h-full text-base"
        />
      )}
      <CommandList
        data-base-ui-swipe-ignore=""
        className={cn(
          'min-h-0 flex-1 overscroll-contain',
          phone
            ? 'max-h-none px-2 py-1.5 pb-[env(safe-area-inset-bottom,0px)]'
            : 'max-h-[440px] p-1.5'
        )}
      >
        {phone && term !== '' && asked === '' && (
          <p className="px-4 py-3 text-center text-sm text-muted-foreground">
            Clienții și lucrătorii apar de la 3 litere.
          </p>
        )}
        {groups.map((group, index) => (
          <Fragment key={group.id}>
            {index > 0 && (
              <CommandSeparator
                alwaysRender
                className={cn('my-1.5', phone ? '-mx-2' : '-mx-1.5')}
              />
            )}
            <CommandGroup
              heading={group.heading}
              className="p-0 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1"
            >
              {group.rows}
            </CommandGroup>
          </Fragment>
        ))}
        {term === '' && groups.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Caută un client după nume sau CUI, un lucrător sau o pagină.
          </p>
        )}
        {records.isError && asked !== '' && (
          <p role="status" className="px-4 py-3 text-center text-sm text-muted-foreground">
            Nu am putut căuta clienții și lucrătorii. Încearcă din nou.
          </p>
        )}
        {waiting && groups.length === 0 && (
          <p role="status" className="px-4 py-8 text-center text-sm text-muted-foreground">
            Se caută…
          </p>
        )}
        {nothing && (
          <div
            data-testid="search-nothing"
            className="grid justify-items-center gap-2.5 px-4 py-7 text-center text-sm"
          >
            <p>
              Nu am găsit nimic pentru „<span {...replayMask}>{term}</span>”.
            </p>
            {helpHome && (
              <a
                href={helpHome}
                target={helpTarget}
                data-testid="search-help-home"
                onClick={(event) => {
                  captureHelpOpened();
                  openHelpTab(event);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 font-medium underline underline-offset-[3px]"
              >
                Caută în ajutor
                <ExternalLink aria-hidden="true" className="size-3.5" />
              </a>
            )}
          </div>
        )}
      </CommandList>
      {!phone && (
        <div
          aria-hidden="true"
          className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2.5 text-xs text-muted-foreground"
        >
          {!nothing && (
            <>
              <span className="inline-flex items-center gap-1">
                <Key>↑</Key>
                <Key>↓</Key> navighezi
              </span>
              <span className="inline-flex items-center gap-1">
                <Key>↵</Key> deschizi
              </span>
            </>
          )}
          <span className="inline-flex items-center gap-1">
            <Key>Esc</Key> închizi
          </span>
          {term !== '' && asked === '' && <span>Clienții și lucrătorii apar de la 3 litere</span>}
        </div>
      )}
    </Command>
  );
}
