import { Trans } from '@lingui/react/macro';
import { Button, buttonVariants } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';
import { FileText, LoaderCircle, PenLine } from 'lucide-react';

import { useGetPortalSigningAgreementState } from '@/api/generated/api';
import { OpeningFailure, OpeningTrigger } from '@/components/document-opening';
import { cardClass } from '@/components/page';
import type { Participation } from '@/features/participation/participation-context';
import { useApiRequest } from '@/lib/request';

import { ownAgreementReading, useOwnAgreementOpening, useOwnAgreementText } from './own-agreement';
import type { OwnAgreementState } from './signing-items';

export function AgreementSection({ participation }: { participation: Participation }) {
  const apiRequest = useApiRequest();
  const employeeId = participation.employeeId;
  const state = useGetPortalSigningAgreementState(participation.participantId, {
    request: apiRequest,
    query: { enabled: employeeId !== null },
  });
  if (employeeId === null || !state.data) return null;
  const { agreement, unavailable } = state.data;
  const { canSign, readable } = ownAgreementReading(state.data);

  return (
    <section
      aria-labelledby="agreement-title"
      data-testid="account-agreement"
      data-state={agreement?.state ?? 'none'}
      className={cn(cardClass, 'grid gap-3 px-4 py-4 sm:px-5')}
    >
      <div className="grid gap-1">
        <h2 data-replay-copy id="agreement-title" className="font-semibold">
          <Trans>Actul adițional privind semnarea electronică</Trans>
        </h2>
        <p data-replay-copy className="text-sm leading-relaxed text-muted-foreground">
          <Trans>
            Actul adițional la contractul de muncă prin care accepți să semnezi în portal fișele de
            instruire și declarațiile date în cercetarea unui eveniment.
          </Trans>
        </p>
      </div>
      <AgreementState agreement={agreement} unavailable={unavailable} />
      {readable && (
        <div className="flex flex-wrap gap-2">
          {canSign && (
            <Button asChild className="h-10 px-4">
              <Link
                to="/semneaza"
                search={{ acord: employeeId }}
                data-replay-copy
                data-testid="account-agreement-sign"
              >
                <PenLine aria-hidden="true" />
                <Trans>Semnează</Trans>
              </Link>
            </Button>
          )}
          <AgreementPdf participantId={participation.participantId} state={state.data} />
        </div>
      )}
    </section>
  );
}

function AgreementPdf({
  participantId,
  state,
}: {
  participantId: string;
  state: OwnAgreementState;
}) {
  const opening = useOwnAgreementOpening(participantId, state);
  if (!opening) return null;
  const busy = opening.kind === 'drawn' && opening.busy;
  return (
    <>
      <OpeningTrigger
        opening={opening}
        testId="agreement-pdf"
        className={cn(buttonVariants({ variant: 'outline' }), 'h-10')}
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" />
        ) : (
          <FileText aria-hidden="true" />
        )}
        <Trans>Deschide PDF</Trans>
      </OpeningTrigger>
      <OpeningFailure opening={opening} className="w-full" />
    </>
  );
}

function AgreementState({ agreement, unavailable }: OwnAgreementState) {
  const text = useOwnAgreementText({ agreement, unavailable });
  const done =
    agreement?.awaiting === null &&
    (agreement.state === 'signed_electronically' ||
      agreement.state === 'signed_on_paper' ||
      agreement.state === 'in_contract');
  return (
    <p
      data-testid="account-agreement-state"
      className={cn(
        'w-fit rounded-md px-2.5 py-1 text-sm font-medium',
        done ? 'bg-success text-success-foreground' : 'bg-muted text-foreground'
      )}
    >
      {text}
    </p>
  );
}
