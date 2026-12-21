import { documentSetOf } from '@ssm-usor/contracts';
import { linkOptions, useNavigate, useRouter } from '@tanstack/react-router';

import { keepOpener, stepsBackToOpener } from '@/app/opener';
import { documentRowLink } from '@/features/documents/document-sets';
import { opensSettings } from '@/features/settings/settings-search';

import { currentWayBack, endWayBack, type WayBack } from './way-back';

function clientSection({ to, typeKey }: WayBack) {
  if (to === 'document') {
    return typeKey && documentSetOf(typeKey) === 'fire_safety' ? 'documente-su' : 'documente-ssm';
  }
  if (to === 'fire-safety-documents') return 'documente-su';
  if (to === 'documents') return 'documente-ssm';
  if (to === 'client-contract') return 'contract';
  return to;
}

// A same-page fix on the lead page needs no way back: the contract is right there.
export function fixedHere(pathname: string, inSettings: boolean, wayBack: WayBack) {
  if (inSettings) return true;
  const client = `/clienti/${wayBack.clientId}`;
  if (wayBack.to === 'training-sheet') {
    const employee = `${client}/angajati/${wayBack.employeeId}`;
    return pathname === employee || pathname === `${employee}/editare`;
  }
  return (
    pathname.startsWith('/organizatie') ||
    (wayBack.to !== 'lead-contract' &&
      pathname.startsWith(`${client}/`) &&
      !pathname.startsWith(`${client}/${clientSection(wayBack)}`))
  );
}

export const backLabels = {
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

export function useWayBackNavigation() {
  const router = useRouter();
  const navigate = useNavigate();

  const stepsToStart = (wayBack: WayBack, target: ReturnType<typeof wayBackTarget>) => {
    const state = router.history.location.state;
    const { from } = wayBack;
    if (!from || state.opener !== from.index) return null;
    if (router.buildLocation(target).pathname !== from.pathname) return null;
    return stepsBackToOpener(state);
  };

  function back(wayBack: WayBack) {
    const target = wayBackTarget(wayBack);
    const destination = router.buildLocation(target).pathname;
    const finish = () => {
      const { location } = router.state;
      if (
        location.pathname === destination &&
        !opensSettings(location) &&
        currentWayBack(wayBack.userId)?.startedAt === wayBack.startedAt
      )
        endWayBack();
    };
    const settings = opensSettings(router.state.location);
    const steps = settings ? null : stepsToStart(wayBack, target);
    if (steps === null) {
      void navigate({ ...target, state: keepOpener, replace: settings }).then(finish);
      return;
    }
    const stop = router.subscribe('onResolved', ({ toLocation }) => {
      stop();
      if (
        toLocation.pathname !== destination ||
        toLocation.state.__TSR_index !== wayBack.from?.index
      )
        return;
      void navigate({ ...target, state: keepOpener, replace: true, resetScroll: false }).then(
        finish
      );
    });
    router.history.go(steps);
  }
  return { back, stepsToStart };
}
