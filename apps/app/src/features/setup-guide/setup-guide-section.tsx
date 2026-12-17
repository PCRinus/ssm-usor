import { Button } from '@ssm-usor/ui/components/button';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { Eye } from 'lucide-react';
import { useId } from 'react';

import { LoadFailed } from '@/components/load-failed';
import { SectionCard } from '@/components/section-card';

import { type GuideHiddenReason, useSetupGuide } from './setup-guide-context';
import { totalSteps } from './steps';

const hiddenReasons: Record<GuideHiddenReason, string> = {
  'read-only': 'Ghidul nu se arată cât contul e doar pentru citire.',
  impersonation: 'Ghidul nu se arată cât acționezi în locul unui admin.',
  'import-upload': 'Ghidul reapare când ieși de pe pagina de încărcare a fișierelor.',
  editor: 'Ghidul nu se arată pe pagina unui document sau a unui plan de evacuare.',
};

export function SetupGuideSection({ onReopened }: { onReopened?: () => void }) {
  const { guide, isPending, isError, error, retry, doneCount, reopen, hiddenBecause } =
    useSetupGuide();
  const reasonId = useId();

  return (
    <SectionCard data-testid="settings-guides" title="Ghid de configurare">
      {isError ? (
        <LoadFailed error={error} onRetry={retry}>
          Nu am putut încărca ghidul de configurare.
        </LoadFailed>
      ) : isPending || !guide ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <div
          data-testid="settings-setup-guide"
          className="flex flex-wrap items-center gap-x-4 gap-y-3"
        >
          <div className="grid min-w-[min(100%,14rem)] flex-1 gap-1">
            <span data-testid="settings-setup-guide-progress" className="font-medium tabular-nums">
              {doneCount} din {totalSteps} pași făcuți
            </span>
            <p className="text-sm text-muted-foreground">
              Pașii prin care pornești: firma, primul client, documentația, instruirea și
              semnăturile.
            </p>
            {hiddenBecause && (
              <p
                id={reasonId}
                data-testid="settings-setup-guide-hidden"
                className="text-sm text-muted-foreground"
              >
                {hiddenReasons[hiddenBecause]}
              </p>
            )}
          </div>
          <Button
            data-testid="settings-setup-guide-show"
            variant="secondary"
            size="sm"
            className="max-sm:w-full"
            disabled={Boolean(hiddenBecause)}
            aria-describedby={hiddenBecause ? reasonId : undefined}
            onClick={() => {
              reopen('settings');
              onReopened?.();
            }}
          >
            <Eye aria-hidden="true" />
            Arată ghidul
          </Button>
        </div>
      )}
    </SectionCard>
  );
}
