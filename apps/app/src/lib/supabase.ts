import { createSupabaseClient } from '@ssm-usor/spa-runtime/session';
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const supabase = createSupabaseClient({
  url,
  publishableKey,
  flowType: 'pkce',
});

// Verifies the current password on an isolated non-persisting client so the active aal2 session
// is never replaced with an aal1 session (ADR 057).
export async function verifyCurrentPassword(credentials: {
  email: string;
  password: string;
  options: { captchaToken?: string };
}) {
  if (!url || !publishableKey) {
    return { userId: null, error: { message: 'Authentication is not configured.' } };
  }
  const ephemeral = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await ephemeral.auth.signInWithPassword(credentials);
  if (!error) await ephemeral.auth.signOut({ scope: 'local' }).catch(() => undefined);
  return { userId: data.user?.id ?? null, error };
}
