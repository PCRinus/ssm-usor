import { type DocumentSet, documentSetOf } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { toast } from '@ssm-usor/ui/lib/toast';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { ArrowLeft, ChevronRight, CircleCheck, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import {
  getGetClientOverviewQueryKey,
  getGetDocumentReadinessQueryKey,
  getListClientDocumentsQueryKey,
  useGetDocumentReadiness,
  useListClientDocuments,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { keepOpener, openedHere, stepsBackToOpener } from '@/app/opener';
import { useMe } from '@/features/account/use-me';
import { useAuth } from '@/features/auth/auth-context';
import { setParams } from '@/features/documents/document-sets';
import { buildReadinessSections } from '@/features/documents/readiness-sections';
import { opensSettings } from '@/features/settings/settings-search';
import {
  guideDesktopClearance,
  guidePhoneBarClearance,
  useGuideFootprint,
} from '@/features/setup-guide/toast-offset';

import type { MissingRow, MissingTarget } from './missing-rows';
import { showWayBackBar, wayBackSavedToastId, wayBackTarget } from './saved-toast';
import { endWayBack, startWayBack, useWayBack, type WayBack } from './way-back';
import { setWayBackBarClearance } from './way-back-footprint';

type ActionableRow = MissingRow & { target: MissingTarget };

const normalizeHash = (hash: string) => hash.replace(/^#/, '');

const toastGap = 12;
const fallbackClearance = 84;
const narrowDesktopQuery = '(max-width: 1023px)';

function useWideDesktop() {
  const read = () =>
    typeof window === 'undefined'
      ? true
      : typeof window.matchMedia === 'function'
        ? !window.matchMedia(narrowDesktopQuery).matches
        : window.innerWidth >= 1024;
  const [wide, setWide] = useState(read);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(narrowDesktopQuery);
    const update = () => setWide(!media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return wide;
}

const normalizeSearch = (searchStr: string) => {
  const params = new URLSearchParams(searchStr);
  params.sort();
  return params.toString();
};

function barAriaLabel(wayBack: WayBack): string {
  switch (wayBack.to) {
    case 'documents':
    case 'fire-safety-documents':
    case 'document':
      return 'Revenire la documentație';
    case 'client-contract':
    case 'lead-contract':
      return 'Revenire la contract';
    case 'training-sheet':
      return wayBack.domain === 'su' ? 'Revenire la fișa SU' : 'Revenire la fișa SSM';
  }
}

function originTitle(wayBack: WayBack): string {
  switch (wayBack.to) {
    case 'documents':
      return 'Documentație SSM';
    case 'fire-safety-documents':
      return 'Documentație SU';
    case 'document':
      return wayBack.typeKey && documentSetOf(wayBack.typeKey) === 'fire_safety'
        ? 'Documentație SU'
        : 'Documentație SSM';
    case 'client-contract':
      return 'Contractul clientului';
    case 'lead-contract':
      return 'Ofertă și contract';
    case 'training-sheet':
      return wayBack.domain === 'su' ? 'Fișa SU' : 'Fișa SSM';
  }
}

function returnButtonSuffix(wayBack: WayBack): string {
  switch (wayBack.to) {
    case 'documents':
      return ' la Documentație SSM';
    case 'fire-safety-documents':
      return ' la Documentație SU';
    case 'document':
      return ' la document';
    case 'client-contract':
    case 'lead-contract':
      return ' la contract';
    case 'training-sheet':
      return wayBack.domain === 'su' ? ' la Fișa SU' : ' la Fișa SSM';
  }
}

export function WayBackBar() {
  const { session } = useAuth();
  const me = useMe();
  const isOwner = me.data?.membership?.role === 'owner';
  const { request, ready, key, queryClient } = useApi();
  const guide = useGuideFootprint();
  const wideDesktop = useWideDesktop();
  const router = useRouter();
  const navigate = useNavigate();
  const location = useLocation();
  const wayBack = useWayBack(session?.user.id);
  const inSettings = opensSettings(location);
  const active = wayBack !== null && showWayBackBar(location.pathname, inSettings, wayBack);
  const isDocSet = active && (wayBack.to === 'documents' || wayBack.to === 'fire-safety-documents');
  const set: DocumentSet =
    wayBack?.to === 'fire-safety-documents' ? 'fire_safety' : 'occupational_safety';
  const clientId = wayBack?.clientId ?? '';
  const desktopGuideReserve =
    guide && !guide.phone && wideDesktop ? guideDesktopClearance(guide.view) : null;
  const liftedAboveGuide = Boolean(
    guide && guide.view === 'collapsed' && (guide.phone || !wideDesktop)
  );
  const readiness = useGetDocumentReadiness(clientId, setParams(set), {
    request,
    query: {
      queryKey: key(getGetDocumentReadinessQueryKey(clientId, setParams(set))),
      enabled: isDocSet && ready,
    },
  });
  const documents = useListClientDocuments(clientId, setParams(set), {
    request,
    query: {
      queryKey: key(getListClientDocumentsQueryKey(clientId, setParams(set))),
      enabled: isDocSet && ready,
    },
  });
  const barRef = useRef<HTMLDivElement>(null);
  const pendingBackCleanup = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!active) {
      setWayBackBarClearance(null);
      return;
    }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const node = barRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      if (rect.height === 0) {
        setWayBackBarClearance(fallbackClearance);
        return;
      }
      setWayBackBarClearance(Math.max(0, Math.ceil(window.innerHeight - rect.top)) + toastGap);
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(measure);
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    if (barRef.current) observer?.observe(barRef.current);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      setWayBackBarClearance(null);
    };
  }, [active, desktopGuideReserve, liftedAboveGuide]);

  // Refreshes the remaining count after mutations that do not call `useSavedToast()` (such as
  // archiving a workplace or deleting equipment or a job position).
  useEffect(() => {
    if (!isDocSet || !ready || !clientId) return;
    return queryClient.getMutationCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return;
      void queryClient.invalidateQueries({
        queryKey: getGetDocumentReadinessQueryKey(clientId),
      });
      void queryClient.invalidateQueries({
        queryKey: getGetClientOverviewQueryKey(clientId),
      });
    });
  }, [clientId, isDocSet, queryClient, ready]);

  useEffect(
    () => () => {
      pendingBackCleanup.current?.();
      pendingBackCleanup.current = null;
    },
    []
  );

  if (!active) return null;

  const generatedTypeKeys =
    documents.data?.items.filter((item) => item.draft || item.issued).map((item) => item.typeKey) ??
    [];

  const sections =
    isDocSet && readiness.data && documents.data
      ? buildReadinessSections({
          readiness: readiness.data,
          clientId,
          set,
          canEditOrganization: isOwner,
          generatedTypeKeys,
        })
      : null;

  const allRows = sections
    ? [
        ...sections.blocking.flatMap((group) => group.rows),
        ...sections.waiting.flatMap((each) => each.groups.flatMap((group) => group.rows)),
      ]
    : null;
  const totalRemaining = allRows ? allRows.length : null;
  const actionableRows = allRows
    ? allRows.filter((row): row is ActionableRow => row.target !== null)
    : [];

  const pickNextRow = (): ActionableRow | null => {
    if (!isDocSet || actionableRows.length === 0) return null;
    const currentIndex = wayBack.currentKey
      ? actionableRows.findIndex((row) => row.key === wayBack.currentKey)
      : -1;
    const ordered =
      currentIndex >= 0
        ? [...actionableRows.slice(currentIndex + 1), ...actionableRows.slice(0, currentIndex)]
        : actionableRows;
    const targetSignature = (target: MissingTarget) => {
      const built = router.buildLocation(target);
      return `${built.pathname}?${normalizeSearch(built.searchStr)}#${normalizeHash(built.hash)}`;
    };
    const currentRowSignature =
      currentIndex >= 0 ? targetSignature(actionableRows[currentIndex]!.target) : null;
    const currentSearch = normalizeSearch(location.searchStr);
    const currentHash = normalizeHash(location.hash);
    const isDifferentTarget = (row: ActionableRow) => {
      if (row.key === wayBack.currentKey) return false;
      if (currentRowSignature !== null && targetSignature(row.target) === currentRowSignature) {
        return false;
      }
      const built = router.buildLocation(row.target);
      const targetSearch = normalizeSearch(built.searchStr);
      const targetHash = normalizeHash(built.hash);
      return (
        built.pathname !== location.pathname ||
        targetSearch !== currentSearch ||
        (targetHash !== '' && targetHash !== currentHash)
      );
    };
    return ordered.find(isDifferentTarget) ?? null;
  };

  const nextRow = pickNextRow();
  const allReady = totalRemaining === 0;

  async function returnToOrigin() {
    if (!wayBack) return;
    const target = wayBackTarget(wayBack);
    const expected = router.buildLocation(target);
    const state = router.history.location.state;
    const { from } = wayBack;
    const steps =
      from && state.opener === from.index && expected.pathname === from.pathname
        ? stepsBackToOpener(state)
        : null;
    if (steps === null) {
      await navigate({ ...target, state: keepOpener });
      if (router.state.location.pathname === expected.pathname) {
        toast.dismiss(wayBackSavedToastId);
        endWayBack();
      }
      return;
    }
    pendingBackCleanup.current?.();
    const stop = router.subscribe('onResolved', () => {
      stop();
      pendingBackCleanup.current = null;
      if (router.state.location.pathname !== expected.pathname) return;
      toast.dismiss(wayBackSavedToastId);
      endWayBack();
      void navigate({ ...target, state: keepOpener, replace: true, resetScroll: false });
    });
    pendingBackCleanup.current = stop;
    router.history.go(steps);
  }

  async function goToNext() {
    if (!wayBack || !nextRow) return;
    const beforeHref = router.state.location.href;
    const beforeKey = router.state.location.state.__TSR_key;
    const expected = router.buildLocation(nextRow.target);
    const opening = nextRow.target.to.startsWith('/clienti/$clientId/posturi/')
      ? openedHere
      : keepOpener;
    await navigate({
      ...nextRow.target,
      state: nextRow.target.to === '.' ? nextRow.target.state : opening,
    });
    const after = router.state.location;
    const moved =
      after.pathname === expected.pathname &&
      normalizeHash(after.hash) === normalizeHash(expected.hash) &&
      (after.href !== beforeHref || after.state.__TSR_key !== beforeKey);
    if (!moved) return;
    toast.dismiss(wayBackSavedToastId);
    startWayBack({
      userId: wayBack.userId,
      clientId: wayBack.clientId,
      to: wayBack.to,
      ...(wayBack.typeKey ? { typeKey: wayBack.typeKey } : {}),
      ...(wayBack.employeeId ? { employeeId: wayBack.employeeId } : {}),
      ...(wayBack.domain ? { domain: wayBack.domain } : {}),
      ...(wayBack.from ? { from: wayBack.from } : {}),
      currentKey: nextRow.key,
    });
  }

  return (
    <aside
      aria-label={barAriaLabel(wayBack)}
      data-testid="way-back-bar"
      data-guide-offset={
        desktopGuideReserve !== null ? 'desktop' : liftedAboveGuide ? 'phone' : undefined
      }
      style={
        desktopGuideReserve !== null
          ? { paddingRight: desktopGuideReserve }
          : liftedAboveGuide
            ? { bottom: guidePhoneBarClearance }
            : undefined
      }
      className="sticky bottom-3 z-20 w-full pb-3 sm:bottom-4 sm:pb-4"
    >
      <div
        className={cn(
          'mx-auto w-full max-w-7xl px-4 sm:px-8 lg:px-10',
          desktopGuideReserve !== null && 'pr-0 sm:pr-0 lg:pr-0'
        )}
      >
        <div
          ref={barRef}
          data-testid="way-back-bar-card"
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 rounded-xl bg-primary px-4 py-3 text-primary-foreground shadow-sm sm:flex sm:flex-wrap sm:justify-between sm:gap-x-4"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-sm sm:flex-1">
            <span data-testid="way-back-origin" className="font-semibold">
              {originTitle(wayBack)}
            </span>
            {totalRemaining !== null && (
              <>
                <span aria-hidden="true" className="text-primary-foreground/45">
                  ·
                </span>
                {allReady ? (
                  <span
                    data-testid="way-back-remaining"
                    className="inline-flex items-center gap-1.5 font-medium text-brand-lime"
                  >
                    <CircleCheck aria-hidden="true" className="size-4 shrink-0" />
                    Gata de generat
                  </span>
                ) : (
                  <span data-testid="way-back-remaining" className="text-primary-foreground/85">
                    {totalRemaining} de completat
                  </span>
                )}
              </>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            data-testid="way-back-dismiss"
            aria-label="Închide bara de revenire"
            onClick={endWayBack}
            className="text-primary-foreground/75 hover:bg-primary-foreground/15 hover:text-primary-foreground sm:order-3"
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
          <div
            className={cn(
              'col-span-2 grid gap-2 sm:order-2 sm:flex sm:flex-wrap sm:items-center',
              nextRow && 'grid-cols-2'
            )}
          >
            <Button
              type="button"
              size="sm"
              data-testid="way-back-return"
              aria-label={`Înapoi${returnButtonSuffix(wayBack)}`}
              onClick={() => void returnToOrigin()}
              className={cn(
                'max-sm:h-10 max-sm:w-full',
                nextRow
                  ? 'bg-primary-foreground/15 text-primary-foreground hover:bg-primary-foreground/25'
                  : 'bg-card text-foreground hover:bg-card/90'
              )}
            >
              <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
              <span>
                Înapoi
                <span className={nextRow ? 'hidden sm:inline' : undefined}>
                  {returnButtonSuffix(wayBack)}
                </span>
              </span>
            </Button>
            {nextRow && (
              <Button
                type="button"
                size="sm"
                data-testid="way-back-next"
                onClick={() => void goToNext()}
                className="bg-card text-foreground hover:bg-card/90 max-sm:h-10 max-sm:w-full"
              >
                Următorul pas
                <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
