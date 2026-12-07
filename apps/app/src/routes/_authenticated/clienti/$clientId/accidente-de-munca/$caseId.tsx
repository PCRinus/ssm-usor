import { createFileRoute, notFound } from '@tanstack/react-router';
import { z } from 'zod';

import { getGetWorkAccidentQueryKey, getGetWorkAccidentQueryOptions } from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import { withUserId } from '@/api/use-api';
import { caseTitle } from '@/features/work-accidents/work-accident-format';
import {
  WorkAccidentError,
  WorkAccidentNotFound,
  WorkAccidentPage,
} from '@/features/work-accidents/work-accident-page';
import { WorkAccidentPending } from '@/features/work-accidents/work-accident-pending';
import { formatRoDateOf } from '@/lib/dates';

export const Route = createFileRoute(
  '/_authenticated/clienti/$clientId/accidente-de-munca/$caseId'
)({
  staticData: { fullPage: true },
  params: { parse: (params) => ({ caseId: z.uuid().parse(params.caseId) }) },
  loader: async ({ params, context: { apiRequest, queryClient, auth } }) => {
    const key = withUserId(auth.getSnapshot().session?.user.id);
    try {
      const { case: accident } = await queryClient.ensureQueryData(
        getGetWorkAccidentQueryOptions(params.clientId, params.caseId, {
          request: apiRequest,
          query: { queryKey: key(getGetWorkAccidentQueryKey(params.clientId, params.caseId)) },
        })
      );
      return { crumb: `${caseTitle(accident)} · ${formatRoDateOf(accident.occurredAt)}` };
    } catch (cause) {
      if (cause instanceof ApiHttpError && cause.status === 404) throw notFound();
      throw cause;
    }
  },
  component: WorkAccidentPage,
  pendingComponent: WorkAccidentPending,
  notFoundComponent: WorkAccidentNotFound,
  errorComponent: WorkAccidentError,
});
