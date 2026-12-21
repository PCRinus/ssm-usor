import type { SupabaseClient } from '@supabase/supabase-js';

import { supabase, supabasePublishableKey, supabaseUrl } from '@/lib/supabase';

let storageClientPromise: Promise<SupabaseClient> | null = null;

function getStorageClient(): Promise<SupabaseClient> {
  if (!supabase || !supabaseUrl || !supabasePublishableKey) {
    return Promise.reject(new Error('Supabase is not configured.'));
  }
  if (storageClientPromise) return storageClientPromise;
  const auth = supabase.auth;
  const url = supabaseUrl;
  const key = supabasePublishableKey;
  const pending = import('@supabase/supabase-js')
    .then(({ createClient }) =>
      createClient(url, key, {
        accessToken: async () => (await auth.getSession()).data.session?.access_token ?? null,
      })
    )
    .catch((error) => {
      storageClientPromise = null;
      throw error;
    });
  storageClientPromise = pending;
  return pending;
}

// The bucket's policy takes the object only under the path the API registered, from the member's
// own session, while the file is uploading (ADR 030): the API never carries the bytes.
export async function uploadImportObject(storagePath: string, file: Blob, contentType: string) {
  const storageClient = await getStorageClient();
  const { error } = await storageClient.storage
    .from('imports')
    .upload(storagePath, file, { contentType, upsert: false });
  if (error) throw error;
}

export async function sha256Of(file: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
