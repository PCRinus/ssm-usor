import { Trans, useLingui } from '@lingui/react/macro';
import { type AnalyticsPurpose, currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
import { unansweredPurposes } from '@ssm-usor/observability';
import { Button } from '@ssm-usor/ui/components/button';
import { Outlet } from '@tanstack/react-router';
import { useState } from 'react';

import { useGetPortalMe } from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import { usePostHogSession } from '@/app/observability/use-posthog-session';
import { PublicFrame } from '@/app/public-frame';
import { deviceLocale, useActiveLocale } from '@/features/language/locale';
import { useApiRequest } from '@/lib/request';

import { readChosenParticipant, rememberChosenParticipant } from './chosen-participant';
import { ParticipationContext } from './participation-context';
import { SignOutButton } from './sign-out-button';

export function ParticipantGate({ userId }: { userId: string }) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const me = useGetPortalMe({ request: apiRequest });
  const [chosenId, setChosenId] = useState(() => readChosenParticipant(userId));
  const [asked, setAsked] = useState<AnalyticsPurpose[]>();
  const [refused, setRefused] = useState(false);
  const participations = me.data?.participations ?? [];
  const participation =
    participations.length === 1
      ? participations[0]!
      : (participations.find((item) => item.participantId === chosenId) ?? null);
  useActiveLocale(participation?.language ?? deviceLocale());
  usePostHogSession(me, userId, participation);

  if (!asked && me.data) {
    setAsked(unansweredPurposes(me.data.analyticsChoices, currentAnalyticsNoticeVersion));
  }

  // Only a read that succeeds takes a refusal back: another failure after it proves nothing.
  const refusedNow =
    me.isError && (refused || (me.error instanceof ApiHttpError && me.error.status === 403));
  if (refusedNow !== refused) setRefused(refusedNow);

  if (me.isPending) {
    return (
      <main data-testid="portal-loading" className="grid min-h-svh place-items-center">
        <p role="status" className="text-muted-foreground">
          <Trans>Se încarcă…</Trans>
        </p>
      </main>
    );
  }
  // A later read that fails takes nothing away from someone who is already in, a test or the
  // analytics answers they are sending included. Capture stops until a read succeeds.
  if (refusedNow || !me.data) {
    return refusedNow ? (
      <PublicFrame
        testId="portal-no-access"
        title={t`Contul acesta nu are acces la portal`}
        description={t`Portalul se deschide cu adresa de email sau numărul de telefon la care ai primit invitația. Dacă nu ai primit una, cere-i specialistului în securitate și sănătate în muncă al angajatorului tău să te invite.`}
      >
        <SignOutButton />
      </PublicFrame>
    ) : (
      <PublicFrame
        testId="portal-load-error"
        title={t`Portalul nu s-a putut încărca`}
        description={
          <span role="alert">{t`Verifică conexiunea la internet și încearcă din nou.`}</span>
        }
      >
        <Button className="h-12 w-full" onClick={() => void me.refetch()}>
          <Trans>Încearcă din nou</Trans>
        </Button>
      </PublicFrame>
    );
  }

  return (
    <ParticipationContext.Provider
      value={{
        participations,
        participation,
        choose(participantId) {
          rememberChosenParticipant(userId, participantId);
          setChosenId(participantId);
        },
        unansweredPurposes: asked ?? [],
        enter: () => setAsked([]),
      }}
    >
      <Outlet />
    </ParticipationContext.Provider>
  );
}
