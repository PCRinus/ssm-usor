import { Trans } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { useBlocker } from '@tanstack/react-router';
import { useEffect } from 'react';

export function LeaveSigningDialog({ signing }: { signing: boolean }) {
  const blocker = useBlocker({
    // Signing out, here or in another tab, leads there.
    shouldBlockFn: ({ next }) => next.pathname !== '/sign-in',
    enableBeforeUnload: false,
    withResolver: true,
  });
  const { reset } = blocker;
  const stay = () => reset?.();

  // Signing may end before the person answers. Unanswered, the address stays the one they were
  // leaving for, while the page shows the result.
  useEffect(() => () => reset?.(), [reset]);

  return (
    <Dialog open={blocker.status === 'blocked'} onOpenChange={(open) => !open && stay()}>
      <DialogContent data-testid="signing-leave" showCloseButton={false} className="bg-card">
        <DialogHeader className="text-left">
          <DialogTitle data-replay-copy className="text-lg">
            {signing ? (
              <Trans>Se semnează chiar acum</Trans>
            ) : (
              <Trans>Pleci fără să semnezi?</Trans>
            )}
          </DialogTitle>
          <DialogDescription data-replay-copy className="text-[0.9375rem] leading-relaxed">
            {signing ? (
              <Trans>Durează câteva secunde. Dacă pleci acum, nu vezi dacă s-a semnat tot.</Trans>
            ) : (
              <Trans>
                Nu s-a semnat încă nimic cu acest cod. Când te întorci, ceri un cod nou.
              </Trans>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col flex-nowrap sm:flex-row-reverse sm:justify-start">
          <Button
            data-replay-copy
            data-testid="signing-leave-stay"
            className="min-h-12"
            onClick={stay}
          >
            <Trans>Rămân aici</Trans>
          </Button>
          <Button
            data-replay-copy
            data-testid="signing-leave-go"
            variant="bordered"
            className="min-h-12"
            onClick={() => blocker.proceed?.()}
          >
            <Trans>Plec</Trans>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
