import { createSupabaseClient } from '@ssm-usor/spa-runtime/session';

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
export const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const supabase = createSupabaseClient({
  url: supabaseUrl,
  publishableKey: supabasePublishableKey,
  flowType: 'pkce',
});

// Verifies the current password on an isolated non-persisting client so the active aal2 session
// is never replaced with an aal1 session (ADR 057).
export async function verifyCurrentPassword(credentials: {
  email: string;
  password: string;
  options: { captchaToken?: string };
}) {
  const ephemeral = createSupabaseClient({
    url: supabaseUrl,
    publishableKey: supabasePublishableKey,
    persistSession: false,
    autoRefreshToken: false,
  });
  if (!ephemeral) {
    return { userId: null, error: { message: 'Authentication is not configured.' } };
  }
  const { data, error } = await ephemeral.auth.signInWithPassword(credentials);
  if (!error) await ephemeral.auth.signOut({ scope: 'local' }).catch(() => undefined);
  return { userId: data.user?.id ?? null, error };
}
