import { toast } from '@ssm-usor/ui/lib/toast';
import { useRouter } from '@tanstack/react-router';

import { useAuth } from '@/features/auth/auth-context';
import { opensSettings } from '@/features/settings/settings-search';

import { currentWayBack, endWayBack } from './way-back';
import { fixedHere, useWayBackNavigation, wayBackTarget } from './way-back-navigation';

type ToastPosition = NonNullable<NonNullable<Parameters<typeof toast.success>[1]>['position']>;

type SavedToastOptions = { position?: ToastPosition; returning?: boolean };

export function useSavedToast() {
  const { session } = useAuth();
  const router = useRouter();
  const { stepsToStart } = useWayBackNavigation();
  return (message: string, { position, returning = false }: SavedToastOptions = {}) => {
    const wayBack = currentWayBack(session?.user.id);
    const { location } = router.state;
    if (
      returning &&
      wayBack &&
      fixedHere(location.pathname, opensSettings(location), wayBack) &&
      stepsToStart(wayBack, wayBackTarget(wayBack)) !== null
    )
      endWayBack();
    toast.success(message, { position });
  };
}
