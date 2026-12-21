import {
  type AnalyticsPurpose,
  analyticsPurposes,
  currentAnalyticsNoticeVersion,
} from '@ssm-usor/contracts';
import { type CaptureChoices, captureChoicesRead, choiceAllows } from '@ssm-usor/observability';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { Switch } from '@ssm-usor/ui/components/switch';
import { type ReactNode, useId } from 'react';

import { getGetMeQueryKey, type MeResponse, useSetMyAnalyticsChoice } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { LoadFailed } from '@/components/load-failed';
import { SectionCard } from '@/components/section-card';
import { useMe } from '@/features/account/use-me';
import { commonFailure } from '@/lib/api-errors';

export const privacyPolicyUrl = 'https://ssmusor.ro/confidentialitate/';

const purposeCopy: Record<AnalyticsPurpose, { label: string; about: ReactNode }> = {
  analytics: {
    label: 'Analiza utilizării',
    about: (
      <p>
        Vedem ce pagini deschizi, ce butoane apeși și ce erori tehnice apar, ca să știm ce avem de
        îmbunătățit.
      </p>
    ),
  },
  replay: {
    label: 'Înregistrarea sesiunilor',
    about: (
      <>
        <p>
          Putem revedea ce s-a întâmplat pe ecranul tău, ca să aflăm unde se blochează oamenii.
          Ascundem numele persoanelor și datele lor personale. Rămân vizibile datele de lucru ale
          organizației, de exemplu firmele client, posturile și instrucțiunile, cu tot textul pe
          care îl scrii în ele, inclusiv un nume trecut acolo.
        </p>
        <p>
          Înregistrările le vede doar echipa SSM Ușor. Nu evaluăm pe nimeni după ele și nu le arătăm
          organizației tale sau clienților ei.
        </p>
      </>
    ),
  },
};

export function AnalyticsChoicesSection() {
  const me = useMe();
  const read = captureChoicesRead(me);

  return (
    <SectionCard
      data-testid="settings-analytics"
      title="Cum folosești aplicația"
      help="organizatie.confidentialitate"
      description="Alegi ce poate vedea echipa SSM Ușor ca să îmbunătățească aplicația. Ce vedem este legat de contul tău, ca să putem găsi și repara mai repede o problemă pe care o întâmpini. Poți opri oricând una sau pe amândouă și nimic altceva nu se schimbă."
      className="overflow-hidden py-0 *:data-[slot=card-content]:gap-0 *:data-[slot=card-content]:px-0"
    >
      {read.status === 'loading' ? (
        <Skeleton className="m-5 h-40" />
      ) : read.status === 'failed' ? (
        <div className="p-5">
          <LoadFailed
            testId="settings-analytics-unread"
            error={me.error ?? undefined}
            busy={me.isFetching}
            onRetry={() => void me.refetch()}
          >
            Nu am putut citi alegerile tale.
          </LoadFailed>
        </div>
      ) : (
        <div className="divide-y">
          {analyticsPurposes.map((purpose) => (
            <PurposeChoice key={purpose} purpose={purpose} choices={read.choices} />
          ))}
          <p className="p-4 text-sm text-muted-foreground sm:px-6">
            Mai multe găsești în{' '}
            <a
              href={privacyPolicyUrl}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-foreground underline underline-offset-4"
            >
              politica de confidențialitate
            </a>
            .
          </p>
        </div>
      )}
    </SectionCard>
  );
}

function PurposeChoice({
  purpose,
  choices,
}: {
  purpose: AnalyticsPurpose;
  choices: CaptureChoices;
}) {
  const { request, queryClient, key } = useApi();
  const id = useId();
  const queryKey = key(getGetMeQueryKey());
  const save = useSetMyAnalyticsChoice({
    request,
    mutation: {
      // Each answer carries both choices, so two saves at once could bring back the older one.
      scope: { id: 'analytics-choices' },
      // A read started before the save would land after it and bring a withdrawn grant back.
      onSuccess: async (analyticsChoices) => {
        await queryClient.cancelQueries({ queryKey });
        queryClient.setQueryData<MeResponse>(queryKey, (me) => me && { ...me, analyticsChoices });
      },
    },
  });
  const granted = save.isPending
    ? save.variables.data.granted
    : choiceAllows(choices, purpose, currentAnalyticsNoticeVersion);
  const { label, about } = purposeCopy[purpose];

  return (
    <div className="flex items-start justify-between gap-x-6 p-4 sm:px-6 sm:py-5">
      <div className="grid gap-1 text-sm">
        <span id={`${id}-label`} className="font-medium">
          {label}
        </span>
        <div id={`${id}-about`} className="grid max-w-xl gap-1 text-muted-foreground">
          {about}
        </div>
        {save.isError && (
          <p role="alert" className="text-destructive">
            {commonFailure(save.error) ??
              'Nu am putut salva alegerea. Verifică conexiunea și încearcă din nou.'}
          </p>
        )}
      </div>
      <Switch
        data-testid={`settings-${purpose}-switch`}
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
    </div>
  );
}
