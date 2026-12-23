import { watchDeployedVersion } from '@ssm-usor/spa-runtime/version-watch';
import { Toaster } from '@ssm-usor/ui/components/sonner';
import { useEffect } from 'react';

import { isCatalogPreloadError } from '@/app/i18n';
import { useIsDark } from '@/features/theme/theme';

import { showNewVersionToast } from './new-version-toast';
import { ReloadDialog } from './reload-dialog';
import { openOutdatedDialog } from './reload-store';

// The dev server serves no /version.json.
const runningCommit = import.meta.env.DEV ? 'local' : (import.meta.env.VITE_COMMIT_SHA ?? 'local');

export function ReloadPrompts({ running = runningCommit }: { running?: string }) {
  // Mounted for as long as the portal is open, so the page also follows the device while a screen
  // without the theme button is loading.
  const dark = useIsDark();

  useEffect(
    () =>
      watchDeployedVersion({
        running,
        postponedKey: 'ssm-usor:portal-new-version-postponed',
        onNewer: (_commit, postpone) => showNewVersionToast(postpone),
      }),
    [running]
  );

  useEffect(() => {
    const onPreloadError = (event: Event) => {
      if (isCatalogPreloadError(event)) return;
      event.preventDefault();
      openOutdatedDialog('code_file');
    };
    window.addEventListener('vite:preloadError', onPreloadError);
    return () => window.removeEventListener('vite:preloadError', onPreloadError);
  }, []);

  return (
    <>
      <Toaster
        position="bottom-right"
        closeButton
        theme={dark ? 'dark' : 'light'}
        offset={{ bottom: 'var(--portal-toast-bottom)' }}
        mobileOffset={{ bottom: 'var(--portal-toast-bottom)' }}
      />
      <ReloadDialog />
    </>
  );
}
