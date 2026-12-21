import { Notice } from '@ssm-usor/ui/components/notice';
import { createFileRoute } from '@tanstack/react-router';

import { useMe } from '@/features/account/use-me';
import { OrganizationExportPage } from '@/features/organization-exports/organization-export-page';

export const Route = createFileRoute('/_authenticated/organizatie/export-date')({
  staticData: { title: 'Export date' },
  component: OrganizationExportDateRoute,
});

function OrganizationExportDateRoute() {
  const me = useMe();
  // The layout renders this only once the account and its membership are loaded.
  if (!me.data?.membership) return null;
  if (me.data.membership.role !== 'owner') {
    return (
      <Notice variant="info" data-testid="organization-export-owners-only">
        Doar adminii organizației pot descărca datele organizației.
      </Notice>
    );
  }
  return <OrganizationExportPage userEmail={me.data.user.email} />;
}
