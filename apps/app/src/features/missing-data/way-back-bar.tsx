import { countOf, type DocumentSet, documentSetOf } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { linkOptions, useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { ArrowLeft, ChevronRight, CircleCheck, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

import {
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

import type { MissingRow, MissingTarget } from './missing-rows';
import { showWayBackBar, wayBackTarget } from './saved-toast';
import { endWayBack, startWayBack, useWayBack, type WayBack } from './way-back';
import { setWayBackBarVisible } from './way-back-footprint';

type ActionableRow = MissingRow & { target: MissingTarget };

const normalizeHash = (hash: string) => hash.replace(/^#/, '');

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

function returnButtonLabel(wayBack: WayBack): string {
  switch (wayBack.to) {
    case 'documents':
      return 'Înapoi la Documentație SSM';
    case 'fire-safety-documents':
      return 'Înapoi la Documentație SU';
    case 'document':
      return 'Înapoi la document';
    case 'client-contract':
    case 'lead-contract':
      return 'Înapoi la contract';
    case 'training-sheet':
      return wayBack.domain === 'su' ? 'Înapoi la Fișa SU' : 'Înapoi la Fișa SSM';
  }
}

function barReturnTarget(wayBack: WayBack, allReady: boolean) {
  if (wayBack.to === 'documents') {
    return linkOptions({
      to: '/clienti/$clientId/documente-ssm',
      params: { clientId: wayBack.clientId },
      search: { focus: wayBack.fromDialog || allReady ? 'generate' : 'missing-data' },
    });
  }
  if (wayBack.to === 'fire-safety-documents') {
    return linkOptions({
      to: '/clienti/$clientId/documente-su',
      params: { clientId: wayBack.clientId },
      search: { focus: wayBack.fromDialog || allReady ? 'generate' : 'missing-data' },
    });
  }
  return wayBackTarget(wayBack);
}

export function WayBackBar() {
  const { session } = useAuth();
  const me = useMe();
  const isOwner = me.data?.membership?.role === 'owner';
  const { request, ready, key } = useApi();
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
  const pendingBackCleanup = useRef<(() => void) | null>(null);

  useEffect(() => {
    setWayBackBarVisible(active);
    return () => setWayBackBarVisible(false);
  }, [active]);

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
    const currentHash = normalizeHash(location.hash);
    const isDifferentTarget = (row: ActionableRow) => {
      if (row.key === wayBack.currentKey) return false;
      const built = router.buildLocation(row.target);
      const targetHash = normalizeHash(built.hash);
      return (
        built.pathname !== location.pathname ||
        built.searchStr !== '' ||
        (targetHash !== '' && targetHash !== currentHash)
      );
    };
    return ordered.find(isDifferentTarget) ?? null;
  };

  const nextRow = pickNextRow();
  const allReady = totalRemaining === 0;

  async function returnToOrigin() {
    if (!wayBack) return;
    const target = barReturnTarget(wayBack, allReady);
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
        endWayBack();
      }
      return;
    }
    pendingBackCleanup.current?.();
    const stop = router.subscribe('onResolved', () => {
      stop();
      pendingBackCleanup.current = null;
      if (router.state.location.pathname !== expected.pathname) return;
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
    startWayBack({
      userId: wayBack.userId,
      clientId: wayBack.clientId,
      to: wayBack.to,
      ...(wayBack.typeKey ? { typeKey: wayBack.typeKey } : {}),
      ...(wayBack.employeeId ? { employeeId: wayBack.employeeId } : {}),
      ...(wayBack.domain ? { domain: wayBack.domain } : {}),
      ...(wayBack.from ? { from: wayBack.from } : {}),
      ...(wayBack.fromDialog ? { fromDialog: wayBack.fromDialog } : {}),
      currentKey: nextRow.key,
    });
  }

  return (
    <aside
      aria-label="Revenire la documentație"
      data-testid="way-back-bar"
      className="sticky bottom-3 z-20 mx-auto w-full max-w-7xl px-4 pb-3 sm:bottom-4 sm:px-8 sm:pb-4 lg:px-10"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 rounded-xl bg-primary px-4 py-3 text-primary-foreground shadow-sm sm:flex sm:flex-wrap sm:justify-between sm:gap-x-4">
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
                  Toate datele sunt completate
                </span>
              ) : (
                <span data-testid="way-back-remaining" className="text-primary-foreground/85">
                  {countOf(totalRemaining, 'dată rămasă', 'date rămase')}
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
        <div className="col-span-2 grid gap-2 sm:order-2 sm:flex sm:flex-wrap sm:items-center">
          <Button
            type="button"
            size="sm"
            data-testid="way-back-return"
            onClick={() => void returnToOrigin()}
            className={cn(
              'max-sm:h-10 max-sm:w-full',
              nextRow
                ? 'bg-primary-foreground/15 text-primary-foreground hover:bg-primary-foreground/25'
                : 'bg-card text-foreground hover:bg-card/90'
            )}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            {returnButtonLabel(wayBack)}
          </Button>
          {nextRow && (
            <Button
              type="button"
              size="sm"
              data-testid="way-back-next"
              onClick={() => void goToNext()}
              className="bg-card text-foreground hover:bg-card/90 max-sm:h-10 max-sm:w-full"
            >
              Următoarea dată
              <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
          )}
        </div>
      </div>
    </aside>
  );
}
