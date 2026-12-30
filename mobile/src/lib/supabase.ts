import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://syncroom-backend-mu.vercel.app/api';
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }

  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }

  return client;
}

export function requireSupabaseClient(): SupabaseClient {
  const instance = getSupabaseClient();
  if (!instance) {
    throw new Error(
      'Supabase is not configured. Check EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in mobile/.env.',
    );
  }
  return instance;
}

let refreshInFlight: Promise<Session | null> | null = null;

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
