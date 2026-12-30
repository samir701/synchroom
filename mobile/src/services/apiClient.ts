import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { API_URL, getSupabaseClient, refreshSupabaseSession } from '../lib/supabase';

type RetriableRequestConfig = InternalAxiosRequestConfig & {
  __authRetry?: boolean;
  __netRetryCount?: number;
};

const MAX_TRANSIENT_RETRIES = 2;
const RETRY_DELAYS_MS = [450, 1100];

let cachedAccessToken: string | null = null;
let authListenerBound = false;

function ensureAuthTokenCache() {
  if (authListenerBound) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;
  authListenerBound = true;
  supabase.auth.onAuthStateChange((_event, session) => {
    cachedAccessToken = session?.access_token ?? null;
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientNetworkError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  if (error.code === 'ERR_CANCELED') return false;
  if (!error.response) return true; // DNS blip, OkHttp stale keep-alive, connection reset, timeout
  const status = error.response.status;
  return status === 502 || status === 503 || status === 504 || status === 408;
}

export const apiClient = axios.create({
  baseURL: API_URL,
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(async (config) => {
  ensureAuthTokenCache();
  let token = cachedAccessToken;
  if (!token) {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      token = data.session?.access_token ?? null;
      cachedAccessToken = token;
    }
  }
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function extractApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<{ message?: string }>;
    const serverMessage = axiosErr.response?.data?.message;
    if (typeof serverMessage === 'string' && serverMessage.trim().length > 0) {
      return serverMessage;
    }
    if (axiosErr.code === 'ECONNABORTED') {
      return 'Server took too long to respond. Please try again.';
    }
    if (!axiosErr.response) {
      return 'Unable to reach SyncRoom server. Check your internet connection.';
    }
    if (axiosErr.response.status === 401) {
      return 'Your session expired. Please sign in again.';
    }
    return `Request failed (${axiosErr.response.status}). Please try again.`;
  }
  if (error instanceof Error) return error.message;
  return 'An unexpected error occurred.';
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isAxiosError(error) && error.config) {
      const config = error.config as RetriableRequestConfig;

      // 1. Refresh expired access token once on 401
      if (error.response?.status === 401 && !config.__authRetry) {
        config.__authRetry = true;
        const supabase = getSupabaseClient();
        if (supabase) {
          const refreshed = await refreshSupabaseSession();
          if (refreshed) {
            cachedAccessToken = refreshed.access_token;
            config.headers.Authorization = `Bearer ${refreshed.access_token}`;
            return apiClient(config);
          }
        }
      }

      // 2. Automatically retry transient network / Vercel cold-start / OkHttp keep-alive drops
      const retries = config.__netRetryCount ?? 0;
      if (isTransientNetworkError(error) && retries < MAX_TRANSIENT_RETRIES) {
        config.__netRetryCount = retries + 1;
        await sleep(RETRY_DELAYS_MS[retries] ?? 1000);
        return apiClient(config);
      }
    }
    return Promise.reject(new Error(extractApiErrorMessage(error)));
  },
);

/**
 * Lightweight fire-and-forget ping to wake Vercel Functions before first user interaction.
 */
export function warmupBackend(): void {
  void apiClient.get('/health', { timeout: 15000 }).catch(() => undefined);
}
