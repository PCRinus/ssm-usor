import './styles.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from '@/app/App';
import { activateLocale, sourceLocale } from '@/app/i18n';
import { createPortalRuntime } from '@/app/portal-runtime';
import { deviceLocale } from '@/features/language/locale';
import { openOutdatedDialog } from '@/features/reload/reload-store';
import { supabase } from '@/lib/supabase';

const localeReady = activateLocale(deviceLocale()).catch(() => {
  openOutdatedDialog('code_file');
  return activateLocale(sourceLocale);
});

const runtime = createPortalRuntime(supabase?.auth ?? null);

if (import.meta.hot) {
  import.meta.hot.dispose(() => runtime.dispose());
}

void localeReady.then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App runtime={runtime} />
    </StrictMode>
  );
});
