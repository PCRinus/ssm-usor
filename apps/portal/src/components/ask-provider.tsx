import { Trans } from '@lingui/react/macro';
import { Button } from '@ssm-usor/ui/components/button';
import { Phone } from 'lucide-react';

import { phoneHref } from '@/lib/format';

export function AskProvider({ provider }: { provider: { name: string; phone: string | null } }) {
  const { name, phone } = provider;
  return (
    <section data-testid="ask-provider" className="flex items-center gap-3">
      <div className="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
        <h2 data-replay-copy className="text-[0.9375rem] font-semibold">
          <Trans>Ai o întrebare?</Trans>
        </h2>
        <p className="text-sm text-muted-foreground">
          <Trans>{name}, specialistul tău SSM</Trans>
        </p>
      </div>
      {phone && (
        <Button asChild variant="outline" className="h-11 bg-secondary px-4 text-[0.9375rem]">
          <a href={phoneHref(phone)} data-replay-copy>
            <Phone aria-hidden="true" />
            <Trans>Sună</Trans>
          </a>
        </Button>
      )}
    </section>
  );
}
