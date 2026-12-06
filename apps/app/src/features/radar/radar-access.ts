import type { QueryClient } from '@tanstack/react-query';

import {
  getGetMeQueryKey,
  getGetMeQueryOptions,
  getListRadarQueryKey,
  type MeResponse,
  recordRadarVisit,
} from '@/api/generated/api';
import type { ApiRequestOptions } from '@/api/http';
import { withUserId } from '@/api/use-api';
import type { AuthStore } from '@/features/auth/auth-store';

// The API's switch looks only at the plan and the environment; the page is for owners alone.
export const canSeeRadar = (me: MeResponse | undefined) =>
  me?.features?.radar === true && me.membership?.role === 'owner';

export async function radarAllowed({
  auth,
  apiRequest,
  queryClient,
}: {
  auth: AuthStore;
  apiRequest: ApiRequestOptions;
  queryClient: QueryClient;
}) {
  const key = withUserId(auth.getSnapshot().session?.user.id);
  const me = await queryClient.ensureQueryData(
    getGetMeQueryOptions({ request: apiRequest, query: { queryKey: key(getGetMeQueryKey()) } })
  );
  return canSeeRadar(me);
}

// What is new is counted from the visit before this one, so the visit is recorded when the page
// is left: recording it on arrival would make the next reload show nothing new.
let listShown = false;

export const markRadarListShown = () => {
  listShown = true;
};

export function recordRadarVisitOnLeave({
  apiRequest,
  queryClient,
}: {
  apiRequest: ApiRequestOptions;
  queryClient: QueryClient;
}) {
  if (!listShown) return;
  listShown = false;
  void recordRadarVisit(apiRequest)
    .then(() => queryClient.removeQueries({ queryKey: getListRadarQueryKey() }))
    .catch(() => undefined);
}
