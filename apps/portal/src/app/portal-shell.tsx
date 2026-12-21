import { Navigate, Outlet } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';

import {
  needsPrivacyNotice,
  useParticipations,
} from '@/features/participation/participation-context';
import { PrivacyNoticeGate } from '@/features/participation/privacy-notice';

import { placesOf } from './places';
import { PortalFooter } from './portal-footer';
import { PortalHeader } from './portal-header';

// Most visits ask nothing, so the screen stays out of the first download.
const AnalyticsConsentPage = lazy(() =>
  import('@/features/analytics-consent/analytics-consent-page').then((module) => ({
    default: module.AnalyticsConsentPage,
  }))
);

export function PortalShell() {
  const { participation, unansweredPurposes, enter } = useParticipations();
  if (!participation) return <Navigate to="/alege" replace />;
  if (needsPrivacyNotice(participation)) return <PrivacyNoticeGate participation={participation} />;
  if (unansweredPurposes.length > 0) {
    return (
      <Suspense fallback={null}>
        <AnalyticsConsentPage
          participation={participation}
          purposes={unansweredPurposes}
          onEnter={enter}
        />
      </Suspense>
    );
  }

  return (
    <div className="flex min-h-svh flex-col">
      <PortalHeader participation={participation} places={placesOf(participation)} />
      <div className="flex flex-1 flex-col pb-[calc(var(--portal-bar-height)+env(safe-area-inset-bottom)+1rem)] sm:pb-0">
        <div className="flex-1">
          <Outlet />
        </div>
        <PortalFooter participation={participation} />
      </div>
    </div>
  );
}
