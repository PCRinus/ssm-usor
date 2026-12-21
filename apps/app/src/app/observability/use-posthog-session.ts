import { currentAnalyticsNoticeVersion } from '@ssm-usor/contracts/analytics-notice';
import { allowedCapture, captureChoicesRead } from '@ssm-usor/observability';
import { useLocation } from '@tanstack/react-router';
import { useEffect } from 'react';

import type { MeResponse } from '@/api/generated/api';
import { useAuth } from '@/features/auth/auth-context';

import { captureSession } from './posthog';

interface MeQuery {
  isPending: boolean;
  isError: boolean;
  data: MeResponse | undefined;
}

export function usePostHogSession(me: MeQuery) {
  const { session } = useAuth();
  const href = useLocation({ select: (location) => location.href });
  const membership = me.data?.membership;
  const accountId = membership ? session?.user.id : undefined;
  const role = membership?.role;
  const organizationId = membership?.organization.id;
  const organizationName = membership?.organization.name;
  // PostHog names a person by `email` or `name`; with `$email` it shows the bare user id.
  const name = me.data?.profile?.fullName;
  const email = me.data?.user.email ?? undefined;
  const read = captureChoicesRead(me);
  const loading = read.status === 'loading';
  const { analytics, replay } = allowedCapture({
    read,
    currentNoticeVersion: currentAnalyticsNoticeVersion,
    impersonating: Boolean(me.data?.impersonation),
  });

  useEffect(() => {
    captureSession.follow(
      loading ? null : { analytics, replay },
      accountId && organizationId
        ? {
            accountId,
            person: { name, email },
            profile: { role, organization_id: organizationId },
            group: {
              type: 'organization',
              key: organizationId,
              properties: { name: organizationName },
            },
          }
        : null
    );
  }, [accountId, name, email, role, organizationId, organizationName, loading, analytics, replay]);

  useEffect(() => captureSession.page(href), [href]);

  useEffect(() => () => captureSession.stop(), []);
}
