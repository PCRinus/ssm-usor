import { currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
import { allowedCapture, captureChoicesRead } from '@ssm-usor/observability';
import { useLocation } from '@tanstack/react-router';
import { useEffect } from 'react';

import type { PortalMeResponse } from '@/api/generated/api';

import { captureSession } from './posthog';

interface MeQuery {
  isPending: boolean;
  isError: boolean;
  data: PortalMeResponse | undefined;
}

export function usePostHogSession(
  me: MeQuery,
  accountId: string,
  participationId: string | undefined
) {
  const href = useLocation({ select: (location) => location.href });
  const read = captureChoicesRead(me);
  const loading = read.status === 'loading';
  const { analytics, replay } = allowedCapture({
    read,
    currentNoticeVersion: currentAnalyticsNoticeVersion,
    impersonating: false,
  });

  useEffect(() => {
    captureSession.follow(loading ? null : { analytics, replay }, { accountId, participationId });
  }, [accountId, participationId, loading, analytics, replay]);

  useEffect(() => captureSession.page(href), [href]);

  useEffect(() => () => captureSession.stop(), []);
}
