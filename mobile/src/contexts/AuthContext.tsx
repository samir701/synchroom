import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  requireSupabaseClient,
} from '../lib/supabase';
import { fetchCurrentUser, syncAuthenticatedUser } from '../services/api';
import { warmupBackend } from '../services/apiClient';
import type { AppUser } from '../types';

export interface AuthContextValue {
  user: User | null;
  appUser: AppUser | null;
  session: Session | null;
  loading: boolean;
  isConfigured: boolean;
  isAuthenticated: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (params: {
    email: string;
    password: string;
    displayName?: string;
    username?: string;
  }) => Promise<{ requiresEmailVerification: boolean }>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  const syncOrLoadAppUser = useCallback(async (activeSession: Session | null) => {
    if (!activeSession) {
      setAppUser(null);
      return;
    }
    try {
      const me = await fetchCurrentUser();
      if (me.user) setAppUser(me.user);
      else setAppUser(await syncAuthenticatedUser());
    } catch {
      setAppUser(null);
    }
  }, []);

  useEffect(() => {
    warmupBackend();
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    async function bootstrap() {
      try {
        const { data, error } = await supabase!.auth.getSession();
        if (error) throw error;
        if (!mounted) return;
        setSession(data.session);
        setUser(data.session?.user ?? null);
        await syncOrLoadAppUser(data.session);
      } catch {
        if (!mounted) return;
        setSession(null);
        setUser(null);
        setAppUser(null);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void bootstrap();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (event === 'SIGNED_OUT') {
        setAppUser(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [syncOrLoadAppUser]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const supabase = requireSupabaseClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw new Error(error.message);
      setSession(data.session);
      setUser(data.user);
      await syncOrLoadAppUser(data.session);
    },
    [syncOrLoadAppUser],
  );

  const signUp = useCallback(
    async ({
      email,
      password,
      displayName,
      username,
    }: {
      email: string;
      password: string;
      displayName?: string;
      username?: string;
    }) => {
      const supabase = requireSupabaseClient();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            displayName: displayName?.trim() || undefined,
            username: username?.trim() || undefined,
          },
        },
      });
      if (error) throw new Error(error.message);
      if (data.session) {
        setSession(data.session);
        setUser(data.user);
        try {
          const synced = await syncAuthenticatedUser({
            displayName: displayName?.trim() || undefined,
            username: username?.trim() || undefined,
          });
          setAppUser(synced);
        } catch {
          setAppUser(null);
        }
        return { requiresEmailVerification: false };
      }
      return { requiresEmailVerification: true };
    },
    [],
  );

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    try {
      if (supabase) {
        await supabase.auth.signOut();
      }
    } finally {
      setSession(null);
      setUser(null);
      setAppUser(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    await syncOrLoadAppUser(session);
  }, [session, syncOrLoadAppUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      appUser,
      session,
      loading,
      isConfigured: isSupabaseConfigured,
      isAuthenticated: Boolean(session && user),
      signIn,
      signUp,
      signOut,
      refreshUser,
    }),
    [user, appUser, session, loading, signIn, signUp, signOut, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
