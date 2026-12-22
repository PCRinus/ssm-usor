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
import { Link } from '@tanstack/react-router';
import { useId } from 'react';

import {
  getGetPortalMeQueryKey,
  type PortalMeResponse,
  useGetPortalMe,
  useSetPortalAnalyticsChoice,
} from '@/api/generated/api';
import { rowClass, RowContent, Rows, Section } from '@/components/rows';
import { useAuth } from '@/features/auth/auth-context';
import { privacyPolicyUrl } from '@/features/participation/privacy-notice';
import { useApiRequest } from '@/lib/request';

export function AnalyticsChoicesSection() {
  const { t } = useLingui();
  const me = useGetPortalMe({ request: useApiRequest() });
  const choices = me.data?.analyticsChoices;

  return (
    <Section title={t`Confidențialitate`} testId="account-analytics">
      {!choices && (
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
      )}
      <Rows>
        {choices &&
          analyticsPurposes.map((purpose) => (
            <PurposeChoice key={purpose} purpose={purpose} choices={choices} />
          ))}
        <li>
          <Link
            to="/contul-meu/ce-vedem"
            data-testid="account-analytics-about"
            className={cn(rowClass, 'min-h-14')}
          >
            <RowContent replayCopy title={t`Ce vedem și de ce`} />
          </Link>
        </li>
        <li>
          <Link
            to="/informare"
            data-testid="account-privacy-notice"
            className={cn(rowClass, 'min-h-14')}
          >
            <RowContent replayCopy title={t`Cum folosim datele tale`} />
          </Link>
        </li>
        <li>
          <a
            href={privacyPolicyUrl}
            target="_blank"
            rel="noreferrer"
            className={cn(rowClass, 'min-h-14')}
          >
            <RowContent replayCopy title={t`Politica de confidențialitate`} />
          </a>
        </li>
      </Rows>
    </Section>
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
  const aboutId = useId();
  const title = purpose === 'analytics' ? t`Analiza utilizării` : t`Înregistrarea sesiunilor`;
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
    <li>
      {/* The whole line is the target: the switch alone is too small for a thumb. */}
      <label className={cn(rowClass, 'cursor-pointer')}>
        <RowContent
          replayCopy
          title={title}
          description={
            <span data-replay-copy id={aboutId}>
              {purpose === 'analytics'
                ? t`Ce pagini deschizi și ce erori apar`
                : t`Ce faci pe ecran, fără datele tale`}
            </span>
          }
          trailing={null}
        />
        <Switch
          data-testid={`account-${purpose}-switch`}
          aria-label={title}
          aria-describedby={aboutId}
          className="h-6.5 w-11 *:data-[slot=switch-thumb]:size-5 *:data-[slot=switch-thumb]:data-[state=checked]:translate-x-5"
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
      {save.isError && (
        <p data-replay-copy role="alert" className="px-4 pb-3 text-sm text-destructive">
          <Trans>
            Nu am putut salva alegerea. Verifică conexiunea la internet și încearcă din nou.
          </Trans>
        </p>
      )}
    </li>
  );
}
