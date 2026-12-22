import { Trans, useLingui } from '@lingui/react/macro';
import { useIsDesktop } from '@ssm-usor/ui/hooks/use-mobile';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Link } from '@tanstack/react-router';

import { useGetPortalEmployeeData } from '@/api/generated/api';
import { Page, PageFailed, PageHeader, PageLoading } from '@/components/page';
import { rowClass, RowContent, rowLayout, Rows, Section } from '@/components/rows';
import { useAuth } from '@/features/auth/auth-context';
import { ParticipantLanguagePicker } from '@/features/language/language-picker';
import { MyDataSection } from '@/features/my-data/my-data-section';
import {
  isAdministrator,
  useParticipation,
  useParticipations,
} from '@/features/participation/participation-context';
import { SignOutButton } from '@/features/participation/sign-out-button';
import { AgreementSection } from '@/features/signing/agreement-section';
import { ThemePicker } from '@/features/theme/theme-picker';
import { formatSignInAddress } from '@/lib/format';
import { participationKindMessages } from '@/lib/labels';
import { useApiRequest } from '@/lib/request';

import { AnalyticsChoicesSection } from './analytics-choices-section';

export function AccountPage() {
  const { t, i18n } = useLingui();
  const participation = useParticipation();
  const employed = participation.employeeId !== null;
  const data = useGetPortalEmployeeData(participation.participantId, {
    request: useApiRequest(),
    query: { enabled: employed },
  });
  const employee =
    data.isSuccess && !isAdministrator(participation) ? data.data.employee : undefined;
  const position = employee?.position;
  const number = employee?.employeeNumber;

  return (
    <Page testId="account-page">
      <PageHeader
        title={participation.fullName}
        description={
          position
            ? number
              ? t`${position}, marca ${number}`
              : position
            : i18n._(participationKindMessages[participation.kind])
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid content-start gap-6 lg:gap-7">
          {employed &&
            (data.isSuccess ? (
              <MyDataSection data={data.data} />
            ) : (
              <Section title={t`Datele mele`}>
                {data.isPending ? (
                  <PageLoading />
                ) : (
                  <PageFailed onRetry={() => void data.refetch()} />
                )}
              </Section>
            ))}
          <SettingsSection />
        </div>
        <div className="grid content-start gap-6 lg:gap-7">
          <AnalyticsChoicesSection />
          <SignOutButton className="sm:max-lg:w-60" />
        </div>
      </div>
      <AgreementSection participation={participation} />
    </Page>
  );
}

function SettingsSection() {
  const { t } = useLingui();
  const { session } = useAuth();
  const { participations } = useParticipations();
  const participation = useParticipation();
  const desktop = useIsDesktop();
  const firm = <span data-testid="account-client">{participation.clientName}</span>;

  return (
    <Section title={t`Setări`}>
      <Rows>
        <li className={cn(rowLayout, 'min-h-14')}>
          <RowContent
            replayCopy
            title={t`Intri cu`}
            value={
              <span data-testid="account-address">
                {session ? formatSignInAddress(session.user) : ''}
              </span>
            }
            trailing={null}
          />
        </li>
        <li>
          {participations.length > 1 ? (
            <Link to="/alege" data-testid="account-switch" className={rowClass}>
              <RowContent
                replayCopy
                title={t`Firma`}
                description={firm}
                value={
                  <span data-replay-copy>
                    <Trans>Schimbă</Trans>
                  </span>
                }
              />
            </Link>
          ) : (
            <div className={rowLayout}>
              <RowContent replayCopy title={t`Firma`} description={firm} trailing={null} />
            </div>
          )}
        </li>
        {!desktop && (
          <>
            <li data-testid="account-language">
              <ParticipantLanguagePicker look="row" participation={participation} />
            </li>
            <li data-testid="account-theme">
              <ThemePicker look="row" />
            </li>
          </>
        )}
      </Rows>
    </Section>
  );
}
