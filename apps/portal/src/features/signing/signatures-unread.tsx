import { Trans } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';

import { cardClass } from '@/components/page';

export function SignaturesUnread({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      data-testid="signatures-unread"
      className={`${cardClass} grid gap-3 p-4 sm:flex sm:items-center sm:justify-between`}
    >
      <p data-replay-copy>
        <Trans>Nu am putut verifica ce semnături mai așteaptă.</Trans>
      </p>
      <Button data-replay-copy variant="outline" className="h-11 sm:w-fit" onClick={onRetry}>
        <Trans>Încearcă din nou</Trans>
      </Button>
    </div>
  );
}
