import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/utils/env';

let client: SupabaseClient | null = null;

/**
 * Returns the browser Supabase Auth client configured for persistent sessions
 * and email/recovery redirect detection.
 * Returns null if `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are not configured.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!env.isSupabaseConfigured) {
    return null;
  }

  if (!client) {
    client = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }

  return client;
}

export function requireSupabaseClient(): SupabaseClient {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error(
      'Supabase authentication is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.',
    );
  }
  return supabase;
}

let refreshInFlight: Promise<Session | null> | null = null;

/** Coalesces concurrent refresh attempts across HTTP and Realtime recovery. */
export function refreshSupabaseSession(): Promise<Session | null> {
  if (refreshInFlight) return refreshInFlight;
  const supabase = getSupabaseClient();
  if (!supabase) return Promise.resolve(null);

  refreshInFlight = (async () => {
    const { data, error } = await supabase.auth.refreshSession();
    if (!error && data.session) return data.session;
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return null;
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}
