import { Badge } from '@ssm-usor/ui/components/badge';
import { createFileRoute, Outlet, useMatches } from '@tanstack/react-router';

import { replayMask } from '@/app/observability/replay-masking';
import { HelpLink } from '@/components/help-link';
import { LoadFailed } from '@/components/load-failed';
import { phoneBleed } from '@/components/page-spacing';
import { SectionNav, SectionNavLink } from '@/components/section-nav';
import { TabContent } from '@/components/tab-content';
import { useMe } from '@/features/account/use-me';
import { roleLabels } from '@/features/organization/labels';
import { visibleOrganizationSections } from '@/features/organization/organization-sections';

export const Route = createFileRoute('/_authenticated/organizatie')({
  staticData: { title: 'Organizație' },
  component: OrganizationLayout,
});

function OrganizationLayout() {
  const me = useMe();
  const fullPage = useMatches({
    select: (matches) => matches.some((match) => match.staticData.fullPage),
  });
  const tabBlock = useMatches({
    select: (matches) => matches.some((match) => match.staticData.tabBlock),
  });

  if (me.isPending) {
    return (
      <p role="status" data-testid="organization-loading">
        Se încarcă organizația…
      </p>
    );
  }
  if (me.isError) {
    return (
      <LoadFailed error={me.error} busy={me.isFetching} onRetry={() => void me.refetch()}>
        Nu am putut încărca organizația.
      </LoadFailed>
    );
  }

  const { membership } = me.data;
  // The shell sends an account without an organization to onboarding before this renders.
  if (!membership) return null;
  if (fullPage) return <Outlet />;

  return (
    <div data-testid="organization-page">
      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-3xl font-semibold tracking-tight" {...replayMask}>
          {membership.organization.name}
        </h1>
        <div className="flex items-center gap-1.5">
          <Badge
            variant="secondary"
            data-testid="organization-role"
            className="px-2.5 py-1 text-[13px]"
          >
            Rolul tău: {roleLabels[membership.role]}
          </Badge>
          <HelpLink topic="organizatie.roluri" label="Ajutor: Rolurile" />
        </div>
      </div>
      <SectionNav label="Secțiunile organizației" className={phoneBleed}>
        {visibleOrganizationSections(membership.role === 'owner').map(({ to, label, icon }) => (
          <SectionNavLink key={to} to={to} data-testid="organization-section" icon={icon}>
            {label}
          </SectionNavLink>
        ))}
      </SectionNav>
      <TabContent block={tabBlock}>
        <Outlet />
      </TabContent>
    </div>
  );
}
