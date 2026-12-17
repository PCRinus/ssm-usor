import { currentAnalyticsNoticeVersion } from '@ssm-usor/contracts';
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
  const accountId = me.data?.membership ? session?.user.id : undefined;
  const read = captureChoicesRead(me);
  const loading = read.status === 'loading';
  const { analytics, replay } = allowedCapture({
    read,
    currentNoticeVersion: currentAnalyticsNoticeVersion,
    impersonating: Boolean(me.data?.impersonation),
  });

  useEffect(() => {
    captureSession.follow(loading ? null : { analytics, replay }, accountId ? { accountId } : null);
  }, [accountId, loading, analytics, replay]);

  useEffect(() => captureSession.page(href), [href]);

  useEffect(() => () => captureSession.stop(), []);
}
