import './styles.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from '@/app/App';
import { createAppRuntime } from '@/app/app-runtime';
import { supabase, verifyCurrentPassword } from '@/lib/supabase';

const runtime = createAppRuntime(
  supabase?.auth ?? null,
  undefined,
  undefined,
  undefined,
  verifyCurrentPassword
);

if (import.meta.hot) {
  import.meta.hot.dispose(() => runtime.dispose());
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App runtime={runtime} />
  </StrictMode>
);
