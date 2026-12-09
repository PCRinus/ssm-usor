import { Notice } from '@ssm-usor/ui/components/notice';
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { useMe } from '@/features/account/use-me';
import { ItmReportPage } from '@/features/itm-report/itm-report-page';

export const Route = createFileRoute('/_authenticated/organizatie/raport-itm')({
  staticData: { title: 'Raport ITM' },
  validateSearch: z.object({ semestru: z.string().optional().catch(undefined) }),
  component: OrganizationItmReportPage,
});

function OrganizationItmReportPage() {
  const me = useMe();
  const { semestru } = Route.useSearch();
  const navigate = Route.useNavigate();
  // The layout renders this only once the account and its membership are loaded.
  if (!me.data?.membership) return null;
  if (me.data.membership.role !== 'owner') {
    return (
      <Notice variant="info" data-testid="itm-report-owners-only">
        Doar adminii organizației pregătesc raportul semestrial pentru ITM.
      </Notice>
    );
  }
  return (
    <ItmReportPage
      semester={semestru}
      onSemester={(key) => void navigate({ search: { semestru: key }, replace: true })}
    />
  );
}
