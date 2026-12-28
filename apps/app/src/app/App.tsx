import { Toaster } from '@ssm-usor/ui/components/sonner';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { AuthContext } from '@/features/auth/auth-context';
import { PageIdentityContext } from '@/features/impersonation/page-identity-context';
import { ReloadingPage } from '@/features/impersonation/reloading-page';
import { useWayBackBarVisible } from '@/features/missing-data/way-back-footprint';
import { ReloadPrompts } from '@/features/reload-prompts/reload-prompts';
import { useToasterOffset } from '@/features/setup-guide/toast-offset';

import type { AppRuntime } from './app-runtime';
import { PublicFrame, PublicFrameAction } from './public-frame';

export default function App({ runtime }: { runtime: AppRuntime }) {
  const { auth, queryClient, router, identity } = runtime;
  const { status } = useSyncExternalStore(auth.subscribe, auth.getSnapshot);
  const leaving = useSyncExternalStore(identity.subscribe, identity.leaving);
  const pathname = useSyncExternalStore(
    (listener) => router.history.subscribe(listener),
    () => router.history.location.pathname
  );
  const isAuthFreeRoute = pathname === '/plan-de-evacuare' || pathname === '/plan-de-evacuare/';
  const guideOffset = useToasterOffset();
  const wayBackBarVisible = useWayBackBarVisible();
  const toasterOffset = wayBackBarVisible
    ? {
        offset: {
          ...(typeof guideOffset.offset === 'object' ? guideOffset.offset : {}),
          bottom: 'calc(5.25rem + env(safe-area-inset-bottom, 0px))',
        },
        mobileOffset: {
          ...(typeof guideOffset.mobileOffset === 'object' ? guideOffset.mobileOffset : {}),
          bottom: 'calc(10.5rem + env(safe-area-inset-bottom, 0px))',
        },
      }
    : guideOffset;
  const reloadPage = useMemo(
    () => ({
      page: () => `${router.state.location.pathname}${router.state.location.searchStr}`,
      subscribeToPage: (listener: () => void) => router.subscribe('onResolved', listener),
    }),
    [router]
  );

  useEffect(() => {
    if (!isAuthFreeRoute && (status === 'unconfigured' || status === 'error')) {
      document.title = 'Autentificarea nu este disponibilă — SSM Ușor';
    }
  }, [isAuthFreeRoute, status]);

  if (!isAuthFreeRoute && status === 'loading') {
    return (
      // Plain on purpose: it shows for a moment before every page, the dashboard included.
      <main data-testid="auth-loading" className="grid min-h-svh place-items-center p-5">
        <p role="status">Se încarcă…</p>
      </main>
    );
  }
  if (!isAuthFreeRoute && (status === 'unconfigured' || status === 'error')) {
    return (
      <PublicFrame
        testId="auth-unavailable"
        title="Autentificarea nu este disponibilă"
        description={
          <span role="alert">
            {status === 'unconfigured'
              ? 'Accesul la aplicație nu este încă configurat. Revino puțin mai târziu.'
              : 'Nu am putut restabili sesiunea. Verifică conexiunea și încearcă din nou.'}
          </span>
        }
      >
        <PublicFrameAction onClick={() => window.location.reload()}>
          Încearcă din nou
        </PublicFrameAction>
      </PublicFrame>
    );
  }

  // In place of the router, so nothing built for the identity before stays usable, even when the
  // admin chooses to stay on the page as it unloads.
  if (leaving) return <ReloadingPage onReload={identity.reload} />;

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={auth}>
        <PageIdentityContext value={identity}>
          <RouterProvider router={router} />
        </PageIdentityContext>
        {/* Confirms actions that leave the user on the same page; errors stay inline. */}
        <Toaster position="bottom-right" closeButton {...toasterOffset} />
        <ReloadPrompts {...reloadPage} />
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}
