import { Trans, useLingui } from '@lingui/react/macro';
import {
  type AnalyticsPurpose,
  analyticsPurposes,
  currentAnalyticsNoticeVersion,
} from '@ssm-usor/contracts/analytics-notice';
import { type CaptureChoices, choiceAllows } from '@ssm-usor/observability';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Switch } from '@ssm-usor/ui/components/switch';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';

import {
  getGetPortalMeQueryKey,
  type PortalMeResponse,
  useGetPortalMe,
  useSetPortalAnalyticsChoice,
} from '@/api/generated/api';
import { cardClass } from '@/components/page';
import { useAuth } from '@/features/auth/auth-context';
import { privacyPolicyUrl } from '@/features/participation/privacy-notice';
import { useApiRequest } from '@/lib/request';

export function AnalyticsChoicesSection() {
  const me = useGetPortalMe({ request: useApiRequest() });
  const choices = me.data?.analyticsChoices;

  return (
    <section
      aria-labelledby="analytics-title"
      data-testid="account-analytics"
      className={cn(cardClass, 'divide-y px-4 sm:px-5')}
    >
      <div className="grid gap-1 py-4">
        <h2 data-replay-copy id="analytics-title" className="font-semibold">
          <Trans>Confidențialitate</Trans>
        </h2>
        <p data-replay-copy className="text-sm leading-relaxed text-muted-foreground">
          <Trans>
            Alegi ce poate vedea echipa SSM Ușor ca să îmbunătățească portalul. Ce vedem este legat
            de contul tău, ca să putem găsi și repara mai repede o problemă pe care o întâmpini.
            Poți opri oricând una sau pe amândouă, iar instruirile, testele și semnarea merg la fel.
          </Trans>
        </p>
      </div>
      {choices ? (
        analyticsPurposes.map((purpose) => (
          <PurposeChoice key={purpose} purpose={purpose} choices={choices} />
        ))
      ) : (
        <div className="py-4">
          <Notice
            variant="destructive"
            data-testid="account-analytics-unread"
            action={
              <Button
                data-replay-copy
                variant="outline"
                className="h-11"
                disabled={me.isFetching}
                onClick={() => void me.refetch()}
              >
                <Trans>Încearcă din nou</Trans>
              </Button>
            }
          >
            <span data-replay-copy>
              <Trans>Nu am putut citi alegerile tale.</Trans>
            </span>
          </Notice>
        </div>
      )}
      <p data-replay-copy className="py-4 text-sm text-muted-foreground">
        <Trans>
          Mai multe găsești în{' '}
          <a
            href={privacyPolicyUrl}
            target="_blank"
            rel="noreferrer"
            data-replay-copy
            className="font-medium text-foreground underline underline-offset-4"
          >
            politica de confidențialitate
          </a>
          .
        </Trans>
      </p>
    </section>
  );
}

function PurposeChoice({
  purpose,
  choices,
}: {
  purpose: AnalyticsPurpose;
  choices: CaptureChoices;
}) {
  const { t } = useLingui();
  const request = useApiRequest();
  const queryClient = useQueryClient();
  const { auth, session } = useAuth();
  const accountId = session?.user.id;
  const id = useId();
  const save = useSetPortalAnalyticsChoice({
    request,
    mutation: {
      // Each answer carries both choices, so two saves at once could bring back the older one.
      scope: { id: 'analytics-choices' },
      // A read started before the save would land after it and bring a withdrawn grant back.
      onSuccess: async (analyticsChoices) => {
        // The cache holds the account signed in now, which may no longer be the one that answered.
        if (auth.getSnapshot().session?.user.id !== accountId) return;
        const queryKey = getGetPortalMeQueryKey();
        await queryClient.cancelQueries({ queryKey });
        queryClient.setQueryData<PortalMeResponse>(
          queryKey,
          (me) => me && { ...me, analyticsChoices }
        );
      },
    },
  });
  const granted = save.isPending
    ? save.variables.data.granted
    : choiceAllows(choices, purpose, currentAnalyticsNoticeVersion);

  return (
    <div className="grid gap-1 pt-1.5 pb-4">
      {/* The whole line is the target: the switch alone is too small for a thumb. */}
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 font-medium">
        <span data-replay-copy id={`${id}-label`}>
          {purpose === 'analytics' ? t`Analiza utilizării` : t`Înregistrarea sesiunilor`}
        </span>
        <Switch
          data-testid={`account-${purpose}-switch`}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-about`}
          checked={granted}
          onCheckedChange={(next) =>
            !save.isPending &&
            save.mutate({
              purpose,
              data: { granted: next, noticeVersion: currentAnalyticsNoticeVersion },
            })
          }
        />
      </label>
      <div
        id={`${id}-about`}
        className="grid gap-1 text-sm leading-relaxed text-muted-foreground sm:pr-14"
      >
        {purpose === 'analytics' ? (
          <p data-replay-copy>
            <Trans>
              Vedem ce pagini deschizi, ce butoane apeși și ce erori tehnice apar, ca să știm ce
              avem de îmbunătățit.
            </Trans>
          </p>
        ) : (
          <>
            <p data-replay-copy>
              <Trans>
                Putem revedea ce s-a întâmplat pe ecranul tău, ca să aflăm unde se blochează
                oamenii. Numele, datele personale și ce scrii sunt ascunse.
              </Trans>
            </p>
            <p data-replay-copy>
              <Trans>
                Înregistrările le vede doar echipa SSM Ușor. Nu evaluăm pe nimeni după ele și nu le
                arătăm angajatorului sau prestatorului SSM.
              </Trans>
            </p>
          </>
        )}
      </div>
      {save.isError && (
        <p data-replay-copy role="alert" className="text-sm text-destructive">
          <Trans>
            Nu am putut salva alegerea. Verifică conexiunea la internet și încearcă din nou.
          </Trans>
        </p>
      )}
    </div>
  );
}
