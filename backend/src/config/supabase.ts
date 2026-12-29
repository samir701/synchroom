import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';
import { AppError } from '../utils/appError';

let authClient: SupabaseClient | null = null;
const timedAuthFetch: typeof fetch = (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Supabase Auth request timed out.')), env.SUPABASE_AUTH_TIMEOUT_MS);
  const upstreamSignal = init?.signal;
  const abortFromUpstream = () => controller.abort(upstreamSignal?.reason);
  if (upstreamSignal?.aborted) abortFromUpstream();
  else upstreamSignal?.addEventListener('abort', abortFromUpstream, { once: true });
  return fetch(input, { ...init, signal: controller.signal }).finally(() => {
    clearTimeout(timer);
    upstreamSignal?.removeEventListener('abort', abortFromUpstream);
  });
};
let adminClient: SupabaseClient | null = null;

/**
 * Returns a Supabase client configured with the anon key for server-side
 * token verification via `auth.getUser(token)`.
 */
export function getSupabaseAuthClient(): SupabaseClient {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    throw new AppError(
      'Authentication service is not configured. Missing SUPABASE_URL or SUPABASE_ANON_KEY.',
      503,
    );
  }

  if (!authClient) {
    authClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      global: { fetch: timedAuthFetch },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
  }

  return authClient;
}

/**
 * Returns a privileged Supabase client using the service role key.
 * Use ONLY for trusted server-side administrative operations.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new AppError(
      'Supabase admin service is not configured. Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.',
      503,
    );
  }

  if (!adminClient) {
    adminClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
  }

  return adminClient;
}





