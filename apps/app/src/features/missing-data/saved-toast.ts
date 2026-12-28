import { documentSetOf } from '@ssm-usor/contracts';
import { toast } from '@ssm-usor/ui/lib/toast';
import { QueryClientContext } from '@tanstack/react-query';
import { linkOptions, useNavigate, useRouter } from '@tanstack/react-router';
import { useContext } from 'react';

import { getGetClientOverviewQueryKey, getGetDocumentReadinessQueryKey } from '@/api/generated/api';
import { keepOpener, stepsBackToOpener } from '@/app/opener';
import { useAuth } from '@/features/auth/auth-context';
import { documentRowLink } from '@/features/documents/document-sets';
import { opensSettings } from '@/features/settings/settings-search';

import { currentWayBack, endWayBack, type WayBack } from './way-back';
import { isWayBackBarVisible } from './way-back-footprint';

export const wayBackToastDuration = 10_000;
export const wayBackSavedToastId = 'way-back-saved';

function clientSection({ to, typeKey }: WayBack) {
  if (to === 'document') {
    return typeKey && documentSetOf(typeKey) === 'fire_safety' ? 'documente-su' : 'documente-ssm';
  }
  if (to === 'fire-safety-documents') return 'documente-su';
  if (to === 'documents') return 'documente-ssm';
  if (to === 'client-contract') return 'contract';
  return to;
}

function isClientImportPage(pathname: string, clientId: string) {
  return (
    pathname.startsWith(`/clienti/${clientId}/import`) ||
    pathname.startsWith(`/clienti/${clientId}/angajati/import`)
  );
}

function isTrainingSheetDestination(pathname: string, wayBack: WayBack) {
  const employeeBase = `/clienti/${wayBack.clientId}/angajati/${wayBack.employeeId}`;
  return pathname === employeeBase || pathname === `${employeeBase}/editare`;
}

// Pages that own a sticky bottom action bar (such as /instructiuni/* and client imports) or the
// settings overlay keep the bar out of the way and rely on the save toast instead.
export const showWayBackBar = (pathname: string, inSettings: boolean, wayBack: WayBack) =>
  !inSettings &&
  (wayBack.to === 'training-sheet'
    ? isTrainingSheetDestination(pathname, wayBack)
    : pathname.startsWith('/organizatie') ||
      pathname.startsWith('/evaluari-de-risc') ||
      (wayBack.to !== 'lead-contract' &&
        pathname.startsWith(`/clienti/${wayBack.clientId}/`) &&
        !pathname.startsWith(`/clienti/${wayBack.clientId}/${clientSection(wayBack)}`) &&
        !isClientImportPage(pathname, wayBack.clientId)));

// A same-page fix on the lead page needs no way back: the contract is right there.
export const fixedHere = (pathname: string, inSettings: boolean, wayBack: WayBack) =>
  inSettings ||
  (wayBack.to === 'training-sheet'
    ? isTrainingSheetDestination(pathname, wayBack)
    : pathname.startsWith('/organizatie') ||
      pathname.startsWith('/instructiuni') ||
      pathname.startsWith('/evaluari-de-risc') ||
      (wayBack.to !== 'lead-contract' &&
        pathname.startsWith(`/clienti/${wayBack.clientId}/`) &&
        !pathname.startsWith(`/clienti/${wayBack.clientId}/${clientSection(wayBack)}`)));

const backLabels = {
  documents: 'Înapoi la generare',
  'fire-safety-documents': 'Înapoi la generare',
  document: 'Înapoi la document',
  'client-contract': 'Înapoi la contract',
  'lead-contract': 'Înapoi la contract',
  'training-sheet': 'Înapoi la fișă',
} as const satisfies Record<WayBack['to'], string>;

const trainingTabs = {
  ssm: '/clienti/$clientId/angajati/$employeeId/instruire/ssm',
  su: '/clienti/$clientId/angajati/$employeeId/instruire/su',
} as const;

type ToastPosition = NonNullable<NonNullable<Parameters<typeof toast.success>[1]>['position']>;

type SavedToastOptions = { position?: ToastPosition; returning?: boolean };

export function wayBackTarget(wayBack: WayBack) {
  if (wayBack.to === 'lead-contract') {
    return linkOptions({ to: '/oferte/$leadId', params: { leadId: wayBack.clientId } });
  }
  if (wayBack.to === 'client-contract') {
    return linkOptions({
      to: '/clienti/$clientId/contract',
      params: { clientId: wayBack.clientId },
    });
  }
  if (wayBack.to === 'training-sheet' && wayBack.employeeId && wayBack.domain) {
    return linkOptions({
      to: trainingTabs[wayBack.domain],
      params: { clientId: wayBack.clientId, employeeId: wayBack.employeeId },
    });
  }
  if (wayBack.to === 'document' && wayBack.typeKey) {
    return documentRowLink(wayBack.clientId, wayBack.typeKey);
  }
  if (wayBack.to === 'fire-safety-documents') {
    return linkOptions({
      to: '/clienti/$clientId/documente-su',
      params: { clientId: wayBack.clientId },
      search: { focus: 'generate' },
    });
  }
  return linkOptions({
    to: '/clienti/$clientId/documente-ssm',
    params: { clientId: wayBack.clientId },
    search: { focus: 'generate' },
  });
}

export function useSavedToast() {
  const { session } = useAuth();
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useContext(QueryClientContext);

  const stepsToStart = (wayBack: WayBack, target: ReturnType<typeof wayBackTarget>) => {
    const state = router.history.location.state;
    const { from } = wayBack;
    if (!from || state.opener !== from.index) return null;
    if (router.buildLocation(target).pathname !== from.pathname) return null;
    return stepsBackToOpener(state);
  };

  // `returning`: the caller goes back to its opener right after, which may be the trip's start.
  return (message: string, { position, returning = false }: SavedToastOptions = {}) => {
    const wayBack = currentWayBack(session?.user.id);
    const { location } = router.state;
    const inSettings = opensSettings(location);
    if (!wayBack || !fixedHere(location.pathname, inSettings, wayBack)) {
      toast.success(message, { position });
      return;
    }
    if (
      queryClient &&
      (wayBack.to === 'documents' ||
        wayBack.to === 'fire-safety-documents' ||
        wayBack.to === 'document')
    ) {
      void queryClient.invalidateQueries({
        queryKey: getGetDocumentReadinessQueryKey(wayBack.clientId),
      });
      void queryClient.invalidateQueries({
        queryKey: getGetClientOverviewQueryKey(wayBack.clientId),
      });
    }
    const target = wayBackTarget(wayBack);
    if (returning && stepsToStart(wayBack, target) !== null) {
      endWayBack();
      toast.success(message, { position });
      return;
    }
    if (isWayBackBarVisible() && showWayBackBar(location.pathname, inSettings, wayBack)) {
      toast.success(message, { id: wayBackSavedToastId, position });
      return;
    }
    const back = () => {
      endWayBack();
      if (opensSettings(router.state.location)) {
        void navigate({ ...target, state: keepOpener, replace: true });
        return;
      }
      const steps = stepsToStart(wayBack, target);
      if (steps === null) {
        void navigate({ ...target, state: keepOpener });
        return;
      }
      // Back to the entry it left from, then its address again, which reopens what the trip
      // left open there.
      const stop = router.subscribe('onResolved', () => {
        stop();
        void navigate({ ...target, state: keepOpener, replace: true, resetScroll: false });
      });
      router.history.go(steps);
    };
    toast.success(message, {
      position,
      duration: wayBackToastDuration,
      action: { label: backLabels[wayBack.to], onClick: back },
    });
  };
}
