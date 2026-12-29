import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Loader2,
  Mail,
  Settings,
  User as UserIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';
import { getMyAccount, type UserAccount } from '@/services/userApi';

export function ProfilePage() {
  const { user: authUser } = useAuth();
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const data = await getMyAccount();
        if (mounted) {
          setAccount(data);
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Unable to load profile.');
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
        Loading profile...
      </div>
    );
  }

  if (error || !account) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16">
        <Card className="p-8">
          <div className="flex items-start gap-3 text-red-300">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            <div>
              <h1 className="text-lg font-semibold text-white">Profile unavailable</h1>
              <p className="mt-1 text-sm text-slate-400">{error ?? 'Account not found.'}</p>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const profile = account.profile;
  const joinedDate = new Date(account.createdAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12 md:py-16">
      <Card className="overflow-hidden">
        <div className="h-28 bg-gradient-to-r from-blue-600/30 via-indigo-600/25 to-violet-600/30" />

        <div className="px-4 pb-6 sm:px-8 sm:pb-8">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-full border-4 border-[#0b1124] bg-gradient-to-br from-blue-600/30 to-violet-600/30">
                {profile?.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={`${profile.displayName}'s avatar`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-blue-300">
                    <UserIcon className="h-10 w-10" />
                  </div>
                )}
                <span
                  title={`Status: ${account.presence.status}`}
                  className={`absolute bottom-1 right-1 h-4 w-4 rounded-full border-2 border-[#0b1124] ${
                    account.presence.status === 'ONLINE' ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
              </div>

              <div className="pb-1">
                <h1 className="text-2xl font-bold text-white">
                  {profile?.displayName ?? 'SyncRoom User'}
                </h1>
                <p className="text-sm text-blue-300">@{profile?.username ?? 'listener'}</p>
              </div>
            </div>

            <Button asChild variant="outline" size="sm">
              <Link to="/settings">
                <Settings className="h-4 w-4" />
                Edit Profile & Settings
              </Link>
            </Button>
          </div>

          {profile?.bio && (
            <p className="mt-6 max-w-2xl text-sm leading-relaxed text-slate-300">
              {profile.bio}
            </p>
          )}

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-[#060a18]/80 p-4">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Mail className="h-3.5 w-3.5" />
                Email
              </div>
              <p className="mt-1.5 truncate text-sm font-medium text-white">
                {account.email}
              </p>
              <div className="mt-1.5 inline-flex items-center gap-1 text-xs text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {account.emailVerified || authUser?.email_confirmed_at
                  ? 'Verified'
                  : 'Unverified'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#060a18]/80 p-4">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Calendar className="h-3.5 w-3.5" />
                Member Since
              </div>
              <p className="mt-1.5 text-sm font-medium text-white">{joinedDate}</p>
              <p className="mt-1.5 text-xs text-slate-400">
                Account: {account.accountStatus}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#060a18]/80 p-4">
              <div className="text-xs text-slate-400">Visibility & Presence</div>
              <p className="mt-1.5 text-sm font-medium text-white">
                {profile?.preferences.profileVisibility ?? 'PUBLIC'}
              </p>
              <p className="mt-1.5 text-xs text-slate-400">
                Status: {account.presence.status}
              </p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
