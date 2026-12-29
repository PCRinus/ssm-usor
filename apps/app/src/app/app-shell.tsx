import {
  countOf,
  type DocumentSet,
  type ImportKind,
  type SubscriptionSummary,
} from '@ssm-usor/contracts';
import { Avatar, AvatarFallback } from '@ssm-usor/ui/components/avatar';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@ssm-usor/ui/components/dropdown-menu';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Separator } from '@ssm-usor/ui/components/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarTrigger,
} from '@ssm-usor/ui/components/sidebar';
import { useIsMobile } from '@ssm-usor/ui/hooks/use-mobile';
import { useSidebar } from '@ssm-usor/ui/hooks/use-sidebar';
import { cn } from '@ssm-usor/ui/lib/utils';
import {
  Link,
  Outlet,
  useLocation,
  useMatches,
  useNavigate,
  useRouteContext,
} from '@tanstack/react-router';
import {
  Building2,
  ChevronsUpDown,
  CreditCard,
  LifeBuoy,
  LogOut,
  Megaphone,
  MessageSquareWarning,
  Settings,
} from 'lucide-react';
import {
  type ComponentProps,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useState,
} from 'react';

import type { MeResponseFeatures } from '@/api/generated/api';
import { replayMask } from '@/app/observability/replay-masking';
import { usePostHogSession } from '@/app/observability/use-posthog-session';
import { useSupportChat } from '@/app/observability/use-support-chat';
import { useMe } from '@/features/account/use-me';
import { useAuth } from '@/features/auth/auth-context';
import { endImpersonationBeforeSignOut } from '@/features/impersonation/end-before-sign-out';
import {
  ImpersonationBanner,
  ImpersonationMarker,
} from '@/features/impersonation/impersonation-banner';
import { ImportReadyWatcher } from '@/features/imports/import-ready-watcher';
import { MyImportsProvider } from '@/features/imports/my-imports';
import { useMyImports } from '@/features/imports/use-my-imports';
import { RegenerationsProvider } from '@/features/legislation/regenerations';
import { behindCountOf, useBehindSummary } from '@/features/legislation/use-behind-summary';
import { WayBackBar } from '@/features/missing-data/way-back-bar';
import { captureSearchOpened } from '@/features/search/analytics';
import { SearchBox } from '@/features/search/search-box';
import { useSearchShortcut } from '@/features/search/search-shortcut';
import { SearchTrigger } from '@/features/search/search-trigger';
import { settingsLink } from '@/features/settings/settings-search';
import { useSettingsSection } from '@/features/settings/use-settings';
import { SetupGuideHeaderButton, SetupGuidePanel } from '@/features/setup-guide/setup-guide-panel';
import { SetupGuideProvider } from '@/features/setup-guide/setup-guide-provider';
import { SubscriptionBadge, SubscriptionSeal } from '@/features/subscription/subscription-badge';
import { SubscriptionBar } from '@/features/subscription/subscription-bar';
import { subscriptionPath } from '@/features/subscription/subscription-copy';
import { newCount } from '@/features/updates/release-format';
import { useReleases } from '@/features/updates/use-releases';
import { useUpdateDialogOpen } from '@/features/updates/use-update-dialog-open';
import { captureHelpOpened, helpHref, helpTarget, openHelpTab } from '@/lib/help';

import { releaseTag } from './build-version';
import { CommitVersion } from './commit-version';
import { EditorLayoutContext } from './editor-layout';
import { navigation } from './navigation';
import { ReportProblemContext } from './report-problem-context';
import { ReportProblemDialog } from './report-problem-dialog';
import { readSidebarOpen, saveSidebarOpen } from './sidebar-open';

// Most page loads have nothing unread, so the dialog and its drawer stay out of the first download.
const UpdateDialog = lazy(() =>
  import('@/features/updates/update-dialog').then((module) => ({ default: module.UpdateDialog }))
);

const SettingsView = lazy(() =>
  import('@/features/settings/settings').then((module) => ({ default: module.Settings }))
);

const foldsFor = 200;

const navPill =
  'ml-auto shrink-0 rounded-full bg-brand-lime px-2 py-px text-xs font-semibold text-foreground tabular-nums group-data-[collapsible=icon]:hidden';

// A group's tabs fold open and shut. The group leaves the page once shut, so its links are out of
// the tab order and the screen reader's outline. `starting:` gives the first paint of a mounting
// group its folded size, which is what the opening transition starts from.
function NavGroup({
  open,
  children,
  ...props
}: { open: boolean; children: ReactNode } & ComponentProps<'div'>) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  useEffect(() => {
    if (open) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setShown(false), still ? 0 : foldsFor);
    return () => clearTimeout(timer);
  }, [open]);
  if (!shown) return null;
  return (
    <div
      data-open={open}
      className="grid grid-rows-[1fr] opacity-100 transition-[grid-template-rows,opacity] duration-200 ease-out starting:grid-rows-[0fr] starting:opacity-0 data-[open=false]:grid-rows-[0fr] data-[open=false]:opacity-0 motion-reduce:transition-none"
      {...props}
    >
      {/* The negative margin gives a sub-entry's focus ring room past the clip. */}
      <div className="-mr-1 min-h-0 overflow-hidden pr-1">{children}</div>
    </div>
  );
}

// On a phone and in the icon rail the menu's counts are out of sight, so the toggle carries their sum.
function SidebarToggle({ unread }: { unread: number }) {
  const { isMobile, state } = useSidebar();
  const waiting = useMyImports().waiting?.total ?? 0;
  const behind = behindCountOf(useBehindSummary().data?.counts);
  const total = waiting + behind + unread;
  const shown = total > 0 && (isMobile || state === 'collapsed');
  return (
    <span className="relative inline-grid shrink-0">
      <SidebarTrigger
        data-testid="sidebar-toggle"
        aria-label={
          shown
            ? `Comută meniul lateral: ${countOf(total, 'element de văzut', 'elemente de văzut')}`
            : 'Comută meniul lateral'
        }
      />
      {shown && (
        <span
          aria-hidden="true"
          data-testid="sidebar-toggle-count"
          className="pointer-events-none absolute -top-1.5 -right-2 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-card bg-brand-lime px-1 text-[11px] leading-none font-bold text-foreground tabular-nums"
        >
          {total > 99 ? '99+' : total}
        </span>
      )}
    </span>
  );
}

function initials(name: string | undefined, email: string) {
  const words = name?.split(/\s+/).filter(Boolean) ?? [];
  const letters = words.length > 1 ? `${words[0]![0]}${words.at(-1)![0]}` : (words[0] ?? email);
  return letters.slice(0, 2).toUpperCase();
}

function AppNavigation({
  email,
  name,
  organizationName,
  isOwner,
  features,
  pending,
  onSignOut,
  onReportProblem,
  unreadCount,
  unreadReleases,
  subscription,
}: {
  email: string;
  // Both are missing while the account loads, and for an account that has neither.
  name?: string;
  organizationName?: string;
  isOwner: boolean;
  features: MeResponseFeatures | undefined;
  pending: boolean;
  onSignOut: () => Promise<void>;
  onReportProblem: () => Promise<void>;
  unreadCount: number;
  unreadReleases: number;
  subscription: SubscriptionSummary | null;
}) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const openedFrom = useLocation({ select: (location) => location.state.section });
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false);
  };
  const highlighted = openedFrom ?? pathname;
  const within = (to: string) => highlighted === to || highlighted.startsWith(`${to}/`);
  const helpHome = helpHref();
  const behindCounts = useBehindSummary().data?.counts;
  const waiting = useMyImports().waiting;
  const pillOf = (
    to: string,
    child?: { set?: DocumentSet; kind?: ImportKind }
  ): { count: number; unit: string } => {
    if (to.startsWith('/importuri')) {
      const count = child?.kind ? waiting?.[child.kind] : waiting?.total;
      return { count: count ?? 0, unit: 'de verificat' };
    }
    const count = child?.set
      ? (behindCounts?.[child.set] ?? 0)
      : to === '/legislatie'
        ? behindCountOf(behindCounts)
        : 0;
    return { count, unit: 'documente de actualizat' };
  };
  return (
    <Sidebar collapsible="icon" className="sticky top-16 bottom-auto h-[calc(100svh-4rem)]">
      <SidebarContent>
        <nav aria-label="Navigare principală">
          {navigation.map((section) => {
            const entries = section.entries.filter(
              (entry) =>
                (isOwner || !entry.ownerOnly) &&
                (!('feature' in entry) || features?.[entry.feature] === true)
            );
            const labelId = `nav-section-${section.id}`;
            return (
              <SidebarGroup key={section.id} className="py-1 first:pt-2 last:pb-2">
                {'label' in section && (
                  <SidebarGroupLabel
                    id={labelId}
                    className="h-6 group-data-[collapsible=icon]:-mt-6"
                  >
                    {section.label}
                  </SidebarGroupLabel>
                )}
                <SidebarGroupContent>
                  <SidebarMenu aria-labelledby={'label' in section ? labelId : undefined}>
                    {entries.map((entry) => {
                      const { to, testId, label, icon: Icon } = entry;
                      const children = 'children' in entry ? entry.children : undefined;
                      const inside = within(to);
                      const expanded = children !== undefined && inside;
                      const pill = pillOf(to);
                      return (
                        <SidebarMenuItem key={to}>
                          <SidebarMenuButton
                            asChild
                            isActive={inside}
                            tooltip={label}
                            // The open group's current page carries the highlight; the parent keeps
                            // it only in the icon rail, which hides the group.
                            className={cn(
                              expanded &&
                                'data-[active=true]:bg-transparent group-data-[collapsible=icon]:data-[active=true]:bg-sidebar-accent'
                            )}
                          >
                            <Link
                              to={to}
                              // An active link sets aria-current="page" over the one given here,
                              // so the router may call it active only on the entry's own page.
                              activeOptions={{ exact: true, includeSearch: false }}
                              data-testid={`nav-${testId}`}
                              aria-current={pathname === to ? 'page' : inside ? 'true' : undefined}
                              onClick={closeOnMobile}
                            >
                              <Icon aria-hidden="true" />
                              <span>{label}</span>
                              {!expanded && pill.count > 0 && (
                                <span data-testid={`nav-${testId}-count`} className={navPill}>
                                  {pill.count}
                                  <span className="sr-only"> {pill.unit}</span>
                                </span>
                              )}
                            </Link>
                          </SidebarMenuButton>
                          {children && (
                            <NavGroup open={expanded}>
                              <SidebarMenuSub
                                data-testid={`nav-${testId}-group`}
                                className="mr-0 pr-0"
                              >
                                {children.map((child) => {
                                  const childPill = pillOf(child.to, {
                                    set: 'set' in child ? child.set : undefined,
                                    kind: 'kind' in child ? child.kind : undefined,
                                  });
                                  return (
                                    <SidebarMenuSubItem key={child.to}>
                                      <SidebarMenuSubButton asChild isActive={within(child.to)}>
                                        <Link
                                          to={child.to}
                                          data-testid="nav-sub-entry"
                                          aria-current={within(child.to) ? 'page' : undefined}
                                          onClick={closeOnMobile}
                                        >
                                          <span>
                                            {'navLabel' in child ? child.navLabel : child.label}
                                          </span>
                                          {('set' in child || 'kind' in child) &&
                                            childPill.count > 0 && (
                                              <span data-testid="nav-sub-count" className={navPill}>
                                                {childPill.count}
                                                <span className="sr-only"> {childPill.unit}</span>
                                              </span>
                                            )}
                                        </Link>
                                      </SidebarMenuSubButton>
                                    </SidebarMenuSubItem>
                                  );
                                })}
                              </SidebarMenuSub>
                            </NavGroup>
                          )}
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            );
          })}
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={within('/actualizari')} tooltip="Actualizări">
              <Link
                to="/actualizari"
                data-testid="nav-actualizari"
                aria-current={
                  pathname === '/actualizari' ? 'page' : within('/actualizari') ? 'true' : undefined
                }
                onClick={closeOnMobile}
              >
                <Megaphone aria-hidden="true" />
                <span>Actualizări</span>
                {unreadReleases > 0 && (
                  <span data-testid="nav-actualizari-badge" className={navPill}>
                    {newCount(unreadReleases)}
                  </span>
                )}
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {helpHome && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild tooltip="Ajutor">
                <a
                  href={helpHome}
                  target={helpTarget}
                  data-testid="nav-ajutor"
                  onClick={(event) => {
                    captureHelpOpened();
                    openHelpTab(event);
                    closeOnMobile();
                  }}
                >
                  <LifeBuoy aria-hidden="true" />
                  <span>Ajutor</span>
                </a>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Raportează o problemă"
              data-testid="report-problem"
              onClick={() => {
                if (isMobile) setOpenMobile(false);
                void onReportProblem();
              }}
            >
              <MessageSquareWarning aria-hidden="true" />
              <span>Raportează o problemă</span>
              {unreadCount > 0 && (
                <span
                  className="ml-auto rounded-full bg-primary px-1.5 text-xs text-primary-foreground"
                  aria-label={countOf(unreadCount, 'răspuns necitit', 'răspunsuri necitite')}
                >
                  {unreadCount}
                </span>
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>
          {subscription && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={within(subscriptionPath)} className="h-11">
                <Link to={subscriptionPath} data-testid="nav-subscription" onClick={closeOnMobile}>
                  <CreditCard aria-hidden="true" />
                  <span>Abonament</span>
                  <SubscriptionSeal subscription={subscription} className="ml-auto" />
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  data-testid="account-menu"
                  aria-label="Meniul contului"
                  disabled={pending}
                  className="data-[state=open]:bg-sidebar-accent group-data-[collapsible=icon]:p-0!"
                >
                  <Avatar className="size-8 rounded-lg">
                    <AvatarFallback className="rounded-lg" {...replayMask}>
                      {initials(name, email)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                    <span
                      data-testid="account-name"
                      className="truncate font-medium"
                      {...replayMask}
                    >
                      {name ?? 'Contul meu'}
                    </span>
                    <span
                      data-testid="account-organization"
                      className="truncate text-xs text-muted-foreground"
                      {...(!organizationName && replayMask)}
                    >
                      {organizationName ?? email}
                    </span>
                  </div>
                  <ChevronsUpDown
                    className="ml-auto size-4 group-data-[collapsible=icon]:hidden"
                    aria-hidden="true"
                  />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side={isMobile ? 'top' : 'right'}
                align="end"
                sideOffset={8}
                className="w-64"
              >
                <DropdownMenuLabel className="grid gap-0.5">
                  {name && (
                    <span className="truncate" {...replayMask}>
                      {name}
                    </span>
                  )}
                  <span className="font-normal break-all text-muted-foreground" {...replayMask}>
                    {email}
                  </span>
                  {organizationName && (
                    <span
                      data-testid="account-menu-organization"
                      className="mt-1 truncate text-xs font-normal text-muted-foreground"
                    >
                      {organizationName}
                    </span>
                  )}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild data-testid="account-settings">
                  <Link {...settingsLink('profil')} onClick={closeOnMobile}>
                    <Settings aria-hidden="true" />
                    Setări
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild data-testid="account-organization-link">
                  <Link to="/organizatie" onClick={closeOnMobile}>
                    <Building2 aria-hidden="true" />
                    Organizație
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  data-testid="account-sign-out"
                  disabled={pending}
                  onSelect={() => void onSignOut()}
                >
                  <LogOut aria-hidden="true" />
                  Deconectare
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

export function AppShell() {
  const { auth, session } = useAuth();
  const context = useRouteContext({ from: '__root__' });
  const navigate = useNavigate();
  const phone = useIsMobile();
  const settingsSection = useSettingsSection();
  const settingsPage = phone && settingsSection !== undefined;
  const fullScreenRoute = useMatches({
    select: (matches) => matches.some((match) => match.staticData.editorPage === 'fullscreen'),
  });
  const editorRoute = useMatches({
    select: (matches) => matches.some((match) => match.staticData.editorPage),
  });
  const widePage = useMatches({
    select: (matches) => matches.at(-1)?.staticData.widePage,
  });
  const [editorViews, setEditorViews] = useState(0);
  const countEditorViews = useCallback(
    (change: 1 | -1) => setEditorViews((count) => count + change),
    []
  );
  const fullScreen = fullScreenRoute && !settingsPage;
  const editorPage = (editorRoute || editorViews > 0) && !settingsPage;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportingByEmail, setReportingByEmail] = useState<{ note?: string } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sidebarOpen] = useState(readSidebarOpen);
  const email = session?.user.email ?? 'Contul meu';
  // A failed load leaves the menu with the email alone; the pages report the failure.
  const me = useMe();
  usePostHogSession(me);
  const { openSupport, unreadCount } = useSupportChat(me.data);
  const releases = useReleases();
  const updateDialogOpen = useUpdateDialogOpen();
  const shippedTag = releaseTag();

  function changeSearchOpen(next: boolean) {
    if (next) captureSearchOpened();
    setSearchOpen(next);
  }
  // Word-like editors insert a link with Cmd/Ctrl+K, so the editor keeps it (ADR 052).
  useSearchShortcut(!editorPage, () => changeSearchOpen(!searchOpen));

  async function reportProblem(note?: string) {
    if (await openSupport()) return;
    setReportingByEmail({ note });
  }

  async function signOut() {
    setPending(true);
    setError(null);
    try {
      await endImpersonationBeforeSignOut(context, session?.user.id);
      await auth.signOut();
      await navigate({ to: '/autentificare', replace: true });
    } catch {
      setError('Deconectarea nu a reușit. Verifică conexiunea și încearcă din nou.');
    } finally {
      setPending(false);
    }
  }

  return (
    <SidebarProvider
      defaultOpen={sidebarOpen}
      onOpenChange={saveSidebarOpen}
      className={cn('flex-col', editorPage && 'fixed inset-0 h-dvh min-h-0 overflow-hidden')}
    >
      <SetupGuideProvider
        editorPage={editorPage}
        holdBack={releases.query.isPending || updateDialogOpen}
      >
        <MyImportsProvider>
          <RegenerationsProvider>
            <a
              href="#main-content"
              className="sr-only z-50 rounded-md bg-card p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
            >
              Sari la conținut
            </a>
            {/* On a phone the editor's own bar is the page's only bar, its back arrow the way out. */}
            <header
              className={cn(
                'sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b bg-card px-4 sm:px-6',
                fullScreen ? 'hidden' : editorPage && 'max-sm:hidden'
              )}
            >
              <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                <SidebarToggle unread={unreadCount + releases.unreadCount} />
                <Separator orientation="vertical" className="!h-6" />
                <Link to="/dashboard" aria-label="SSM Ușor — pagina principală">
                  <img
                    data-testid="app-logo"
                    src="/brand/logo.png"
                    alt="SSM Ușor"
                    width={480}
                    height={160}
                    className="h-auto w-28 sm:w-36"
                  />
                </Link>
                {me.data?.impersonation && (
                  <ImpersonationMarker
                    impersonation={me.data.impersonation}
                    organizationName={me.data.membership?.organization.name}
                  />
                )}
                {!phone && me.data?.subscription && (
                  <SubscriptionBadge
                    subscription={me.data.subscription}
                    sms={me.data.smsThisMonth ?? null}
                    credits={me.data.creditsThisMonth ?? null}
                    isOwner={me.data.membership?.role === 'owner'}
                    impersonating={Boolean(me.data.impersonation)}
                  />
                )}
                {!phone && (
                  <SearchTrigger
                    phone={false}
                    shortcut={!editorPage}
                    onOpen={() => changeSearchOpen(true)}
                  />
                )}
              </div>
              <div className="flex shrink-0 items-center gap-3 md:gap-2">
                {phone && (
                  <SearchTrigger phone shortcut={false} onOpen={() => changeSearchOpen(true)} />
                )}
                <SetupGuideHeaderButton variant="ring" />
                <SetupGuideHeaderButton variant="pill" />
              </div>
            </header>
            <div
              className={cn(
                'flex flex-1',
                editorPage ? 'min-h-0 overflow-hidden' : 'min-h-[calc(100svh-4rem)]'
              )}
            >
              {!fullScreen && (
                <AppNavigation
                  email={email}
                  name={me.data?.profile?.fullName}
                  organizationName={me.data?.membership?.organization.name}
                  isOwner={me.data?.membership?.role === 'owner'}
                  features={me.data?.features}
                  pending={pending}
                  onSignOut={signOut}
                  onReportProblem={() => reportProblem()}
                  unreadCount={unreadCount}
                  unreadReleases={releases.unreadCount}
                  subscription={phone ? (me.data?.subscription ?? null) : null}
                />
              )}
              <div className={cn('flex min-w-0 flex-1 flex-col', editorPage && 'min-h-0')}>
                {/* In the content column, not above the header: the sticky header, the sidebar
                  and the section tabs are all placed by the header's fixed height. */}
                {me.data?.impersonation && (
                  <ImpersonationBanner
                    impersonation={me.data.impersonation}
                    organizationName={me.data.membership?.organization.name}
                  />
                )}
                {me.data?.subscription && !editorPage && (
                  <SubscriptionBar
                    subscription={me.data.subscription}
                    sms={me.data.smsThisMonth ?? null}
                    isOwner={me.data.membership?.role === 'owner'}
                    canAct={me.data.membership?.role === 'owner' && !me.data.impersonation}
                  />
                )}
                <main
                  id="main-content"
                  tabIndex={-1}
                  className={cn(
                    'mx-auto w-full flex-1 outline-none',
                    editorPage
                      ? cn(
                          'flex min-h-0 max-w-none flex-col overflow-hidden',
                          !fullScreen && 'px-3 py-3 sm:px-5'
                        )
                      : cn('px-5 py-6 sm:px-8 lg:px-10', widePage ? 'max-w-[110rem]' : 'max-w-7xl')
                  )}
                >
                  {error && (
                    <Notice
                      variant="destructive"
                      data-testid="sign-out-error"
                      className="mb-6"
                      action={
                        <Button
                          data-testid="sign-out-retry"
                          variant="outline"
                          disabled={pending}
                          onClick={() => void signOut()}
                        >
                          Reîncearcă deconectarea
                        </Button>
                      }
                    >
                      {error}
                    </Notice>
                  )}
                  <ReportProblemContext value={reportProblem}>
                    <EditorLayoutContext value={countEditorViews}>
                      {/* Hidden rather than unmounted: text typed on the page is still there
                        when the settings close, or when a turned phone shows it again. */}
                      <div className={settingsPage ? 'hidden' : 'contents'}>
                        <Outlet />
                      </div>
                    </EditorLayoutContext>
                  </ReportProblemContext>
                  {settingsSection && (
                    <Suspense fallback={null}>
                      {/* Keyed by the person: a password typed by one must not wait for the next. */}
                      <SettingsView
                        key={session?.user.id}
                        section={settingsSection}
                        phone={phone}
                      />
                    </Suspense>
                  )}
                </main>
                {!editorPage && <WayBackBar />}
                {!editorPage && (
                  <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-4 text-xs text-muted-foreground sm:px-8 lg:px-10">
                    <span>© {new Date().getFullYear()} SSM Ușor</span>
                    <CommitVersion linked={Boolean(shippedTag && releases.find(shippedTag))} />
                  </footer>
                )}
              </div>
            </div>
            <SearchBox
              open={searchOpen}
              onOpenChange={changeSearchOpen}
              // An admin acting as a member keeps no recent items: they would name another
              // organization's clients and workers once the admin is back in their own account.
              userId={me.data && !me.data.impersonation ? session?.user.id : undefined}
              access={{
                isOwner: me.data?.membership?.role === 'owner',
                features: me.data?.features,
                impersonating: !me.isSuccess || Boolean(me.data.impersonation),
              }}
            />
            <SetupGuidePanel />
            <ImportReadyWatcher />
            <ReportProblemDialog
              open={reportingByEmail !== null}
              note={reportingByEmail?.note}
              onClose={() => setReportingByEmail(null)}
            />
            {releases.newestUnread && (
              <Suspense fallback={null}>
                <UpdateDialog />
              </Suspense>
            )}
          </RegenerationsProvider>
        </MyImportsProvider>
      </SetupGuideProvider>
    </SidebarProvider>
  );
}
