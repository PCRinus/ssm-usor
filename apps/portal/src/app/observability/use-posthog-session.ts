import { currentAnalyticsNoticeVersion } from '@ssm-usor/contracts/analytics-notice';
import { allowedCapture, captureChoicesRead } from '@ssm-usor/observability';
import { useLocation } from '@tanstack/react-router';
import { useEffect } from 'react';

import type { PortalMeResponse } from '@/api/generated/api';
import { useAuth } from '@/features/auth/auth-context';
import type { Participation } from '@/features/participation/participation-context';

import { captureSession } from './posthog';

interface MeQuery {
  isPending: boolean;
  isError: boolean;
  data: PortalMeResponse | undefined;
}

export function usePostHogSession(
  me: MeQuery,
  accountId: string,
  participation: Participation | null
) {
  const { session } = useAuth();
  const href = useLocation({ select: (location) => location.href });
  const email = session?.user.email || undefined;
  const phone = session?.user.phone || undefined;
  const participationId = participation?.participantId;
  const name = participation?.fullName;
  const kind = participation?.kind;
  const clientId = participation?.clientId;
  const clientName = participation?.clientName;
  const organizationName = participation?.organizationName;
  const read = captureChoicesRead(me);
  const loading = read.status === 'loading';
  const { analytics, replay } = allowedCapture({
    read,
    currentNoticeVersion: currentAnalyticsNoticeVersion,
    impersonating: false,
  });

  useEffect(() => {
    captureSession.follow(loading ? null : { analytics, replay }, {
      accountId,
      participationId,
      person: { name, email, phone },
      ...(clientId && {
        group: {
          type: 'client',
          key: clientId,
          properties: { name: clientName, organization_name: organizationName },
        },
        properties: { participant_kind: kind, organization_name: organizationName },
      }),
    });
  }, [
    accountId,
    participationId,
    name,
    email,
    phone,
    kind,
    clientId,
    clientName,
    organizationName,
    loading,
    analytics,
    replay,
  ]);

  useEffect(() => captureSession.page(href), [href]);

  useEffect(() => () => captureSession.stop(), []);
}
