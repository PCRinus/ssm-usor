import { Button } from '@ssm-usor/ui/components/button';
import { useLocation } from '@tanstack/react-router';
import { X } from 'lucide-react';

import { useAuth } from '@/features/auth/auth-context';
import { opensSettings } from '@/features/settings/settings-search';

import { endWayBack, useActiveWayBack } from './way-back';
import { backLabels, fixedHere, useWayBackNavigation } from './way-back-navigation';

const destinations = {
  documents: 'generarea documentației SSM',
  'fire-safety-documents': 'generarea documentației SU',
  document: 'regenerarea unui document',
  'client-contract': 'contractul de prestări servicii',
  'lead-contract': 'contractul de prestări servicii',
  'training-sheet': 'fișa de instruire',
};

export function WayBackBar({ inWindow = false }: { inWindow?: boolean }) {
  const { session } = useAuth();
  const location = useLocation();
  const wayBack = useActiveWayBack(session?.user.id);
  const { back } = useWayBackNavigation();
  if (!wayBack || !fixedHere(location.pathname, opensSettings(location), wayBack)) return null;
  return (
    <div className="shrink-0 border-b bg-section-tab/60 text-foreground" data-testid="way-back-bar">
      <div
        className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 text-sm sm:pl-8 ${inWindow ? 'pr-14' : 'sm:pr-5'}`}
      >
        <p>Completezi date pentru {destinations[wayBack.to]}.</p>
        <div className="flex items-center gap-2 max-sm:w-full">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="max-sm:flex-1"
            onClick={() => back(wayBack)}
          >
            {backLabels[wayBack.to]}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Închide"
            onClick={endWayBack}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
