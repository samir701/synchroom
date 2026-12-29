import axios, { AxiosError } from 'axios';
import { env } from '@/utils/env';
import { getSupabaseClient, refreshSupabaseSession } from '@/lib/supabase';
import type { InternalAxiosRequestConfig } from 'axios';

type RetriableRequestConfig = InternalAxiosRequestConfig & { __authRetry?: boolean };

export const apiClient = axios.create({
  baseURL: env.apiUrl,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

apiClient.interceptors.request.use(async (config) => {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const accessToken = data.session?.access_token;
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
  }
  return config;
});

/**
 * Extracts a clean, user-facing message from Axios / backend API errors
 * without exposing raw internal stack traces.
 */
export function extractApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<{ message?: string }>;
    const serverMessage = axiosErr.response?.data?.message;
    if (typeof serverMessage === 'string' && serverMessage.trim().length > 0) {
      return serverMessage;
    }
    if (axiosErr.code === 'ECONNABORTED') {
      return 'The request timed out. Please check your connection and try again.';
    }
    if (!axiosErr.response) {
      return 'Unable to reach the server. Please verify your internet connection.';
    }
    if (axiosErr.response.status === 401) {
      return 'Your session has expired. Please sign in again.';
    }
    return `Request failed (${axiosErr.response.status}). Please try again.`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'An unexpected error occurred. Please try again.';
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401 && error.config) {
      const config = error.config as RetriableRequestConfig;
      const supabase = getSupabaseClient();
      if (supabase && !config.__authRetry) {
        config.__authRetry = true;
        const failedToken = String(config.headers.Authorization ?? '').replace(/^Bearer\s+/i, '');
        const { data } = await supabase.auth.getSession();
        const currentSession = data.session;
        const currentToken = currentSession?.access_token;
        const expiresAt = currentSession?.expires_at ?? 0;
        const newerValidToken = Boolean(currentToken && currentToken !== failedToken && expiresAt * 1000 > Date.now() + 5_000);
        const refreshed = newerValidToken ? currentSession : await refreshSupabaseSession();
        if (refreshed) {
          config.headers.Authorization = `Bearer ${refreshed.access_token}`;
          return apiClient(config);
        }
      }
    }
    return Promise.reject(new Error(extractApiErrorMessage(error)));
  },
);
