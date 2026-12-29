import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, requireSupabaseClient } from '@/lib/supabase';
import { env } from '@/utils/env';
import {
  fetchCurrentUser,
  syncAuthenticatedUser,
  type AppUser,
} from '@/services/authApi';

export interface AuthContextValue {
  user: User | null;
  appUser: AppUser | null;
  session: Session | null;
  loading: boolean;
  isConfigured: boolean;
  isAuthenticated: boolean;
  isPasswordRecovery: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (params: {
    email: string;
    password: string;
    displayName?: string;
    username?: string;
  }) => Promise<{ requiresEmailVerification: boolean }>;
  signOut: () => Promise<void>;
  resendVerificationEmail: (email: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  refreshUser: () => Promise<void>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const appUserSyncRef = useRef(new Map<string, Promise<void>>());

  const syncOrLoadAppUser = useCallback(async (activeSession: Session | null) => {
    if (!activeSession) { setAppUser(null); return; }
    const token = activeSession.access_token;
    const pending = appUserSyncRef.current.get(token);
    if (pending) { await pending; return; }
    const request = (async () => {
      try {
        const me = await fetchCurrentUser();
        if (me.user) setAppUser(me.user);
        else setAppUser(await syncAuthenticatedUser());
      } catch {
        setAppUser(null);
      }
    })();
    appUserSyncRef.current.set(token, request);
    try { await request; }
    finally { appUserSyncRef.current.delete(token); }
  }, []);
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    async function bootstrapSession() {
      try {
        const { data, error } = await supabase!.auth.getSession();
        if (error) {
          throw error;
        }
        if (!isMounted) return;
        setSession(data.session);
        setUser(data.session?.user ?? null);
        await syncOrLoadAppUser(data.session);
  
      } catch {
        if (!isMounted) return;
        setSession(null);
        setUser(null);
        setAppUser(null);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    void bootstrapSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;

      setSession(nextSession);
      setUser(nextSession?.user ?? null);

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      if (event === 'SIGNED_OUT') {
        setAppUser(null);
        setIsPasswordRecovery(false);
        return;
      }

      // Network work runs from auth actions and bootstrap, outside the Supabase callback.
    });

    return () => {
      isMounted = false;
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

      if (error) {
        throw new Error(error.message);
      }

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
      const redirectTo = `${window.location.origin}/verify-email`;

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            displayName: displayName?.trim() || undefined,
            username: username?.trim() || undefined,
          },
        },
      });

      if (error) {
        throw new Error(error.message);
      }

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
        const { error } = await supabase.auth.signOut();
        if (error) {
          throw new Error(error.message);
        }
      }
    } finally {
      setSession(null);
      setUser(null);
      setAppUser(null);
      setIsPasswordRecovery(false);
    }
  }, []);

  const resendVerificationEmail = useCallback(async (email: string) => {
    const supabase = requireSupabaseClient();
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/verify-email`,
      },
    });

    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const supabase = requireSupabaseClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const supabase = requireSupabaseClient();
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      throw new Error(error.message);
    }

    setIsPasswordRecovery(false);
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
      isConfigured: env.isSupabaseConfigured,
      isAuthenticated: Boolean(session && user),
      isPasswordRecovery,
      signIn,
      signUp,
      signOut,
      resendVerificationEmail,
      requestPasswordReset,
      updatePassword,
      refreshUser,
    }),
    [
      user,
      appUser,
      session,
      loading,
      isPasswordRecovery,
      signIn,
      signUp,
      signOut,
      resendVerificationEmail,
      requestPasswordReset,
      updatePassword,
      refreshUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}









