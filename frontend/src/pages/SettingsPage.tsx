import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Save,
  Sliders,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AvatarUpload } from '@/components/profile/AvatarUpload';
import { useAuth } from '@/hooks/useAuth';
import { validatePasswordResetForm } from '@/utils/authValidation';
import {
  checkUsernameAvailability,
  deleteMyAccount,
  getMyAccount,
  updateMyPreferences,
  updateMyProfile,
  type ProfileVisibility,
  type ThemePreference,
  type UserAccount,
} from '@/services/userApi';

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;

export function SettingsPage() {
  const { user: authUser, signOut, updatePassword, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [account, setAccount] = useState<UserAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Profile form state
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [profileMessage, setProfileMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Preferences state
  const [theme, setTheme] = useState<ThemePreference>('dark');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [profileVisibility, setProfileVisibility] = useState<ProfileVisibility>('PUBLIC');
  const [compactMode, setCompactMode] = useState(false);
  const [prefsMessage, setPrefsMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Password change state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  // Account deletion state
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const data = await getMyAccount();
        if (!mounted) return;
        setAccount(data);
        setDisplayName(data.profile?.displayName ?? '');
        setUsername(data.profile?.username ?? '');
        setBio(data.profile?.bio ?? '');
        setTheme(data.profile?.preferences.theme ?? 'dark');
        setNotificationsEnabled(data.profile?.preferences.notificationsEnabled ?? true);
        setProfileVisibility(data.profile?.preferences.profileVisibility ?? 'PUBLIC');
        setCompactMode(data.profile?.preferences.compactMode ?? false);
      } catch (err) {
        if (mounted) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load settings.');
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

  // Debounced username availability check
  useEffect(() => {
    const trimmed = username.trim();
    const currentUsername = account?.profile?.username ?? '';
    if (!account || !trimmed || trimmed.toLowerCase() === currentUsername.toLowerCase()) {
      setUsernameStatus('idle');
      return;
    }

    if (!USERNAME_REGEX.test(trimmed)) {
      setUsernameStatus('invalid');
      return;
    }

    setUsernameStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const result = await checkUsernameAvailability(trimmed);
        setUsernameStatus(result.available ? 'available' : 'taken');
      } catch {
        setUsernameStatus('idle');
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [username, account]);

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileMessage(null);

    if (!displayName.trim()) {
      setProfileMessage({ type: 'error', text: 'Display name cannot be empty.' });
      return;
    }

    if (!USERNAME_REGEX.test(username.trim())) {
      setProfileMessage({
        type: 'error',
        text: 'Username must be 3–20 characters (letters, numbers, underscores).',
      });
      return;
    }

    if (usernameStatus === 'taken') {
      setProfileMessage({ type: 'error', text: 'That username is already taken.' });
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await updateMyProfile({
        displayName: displayName.trim(),
        username: username.trim(),
        bio: bio.trim() ? bio.trim() : null,
      });
      setAccount(updated);
      setUsernameStatus('idle');
      await refreshUser();
      setProfileMessage({ type: 'success', text: 'Profile updated successfully.' });
    } catch (err) {
      setProfileMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save profile.',
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleAvatarChange(nextUrl: string | null) {
    const updated = await updateMyProfile({ avatarUrl: nextUrl });
    setAccount(updated);
    await refreshUser();
    setProfileMessage({
      type: 'success',
      text: nextUrl ? 'Avatar updated successfully.' : 'Avatar removed.',
    });
  }

  async function handleSavePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPrefsMessage(null);
    setSavingPrefs(true);
    try {
      const updatedPrefs = await updateMyPreferences({
        theme,
        notificationsEnabled,
        profileVisibility,
        compactMode,
      });
      setTheme(updatedPrefs.theme);
      setNotificationsEnabled(updatedPrefs.notificationsEnabled);
      setProfileVisibility(updatedPrefs.profileVisibility);
      setCompactMode(updatedPrefs.compactMode);
      setPrefsMessage({ type: 'success', text: 'Preferences saved.' });
    } catch (err) {
      setPrefsMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save preferences.',
      });
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordMessage(null);

    const validation = validatePasswordResetForm({
      password: newPassword,
      confirmPassword,
    });
    if (!validation.valid) {
      const firstError =
        validation.errors.password ?? validation.errors.confirmPassword ?? 'Invalid password.';
      setPasswordMessage({ type: 'error', text: firstError });
      return;
    }

    setSavingPassword(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage({ type: 'success', text: 'Password updated successfully.' });
    } catch (err) {
      setPasswordMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update password.',
      });
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleDeleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleteError(null);

    if (deleteConfirmation !== 'DELETE MY ACCOUNT') {
      setDeleteError('Please type DELETE MY ACCOUNT exactly to confirm.');
      return;
    }

    setDeleting(true);
    try {
      await deleteMyAccount('DELETE MY ACCOUNT');
      await signOut();
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Unable to delete account.',
      );
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
        Loading settings...
      </div>
    );
  }

  if (loadError || !account || !authUser) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16">
        <Card className="p-8 text-red-300">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            <div>
              <h1 className="text-lg font-semibold text-white">Settings unavailable</h1>
              <p className="mt-1 text-sm text-slate-400">{loadError ?? 'Account not found.'}</p>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-6 py-12 md:py-16">
      <div>
        <h1 className="text-3xl font-bold text-white">Account Settings</h1>
        <p className="mt-1 text-sm text-slate-400">
          Manage your profile, avatar, preferences, and account security.
        </p>
      </div>

      {/* Profile & Avatar */}
      <Card className="p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-2.5 border-b border-slate-800/80 pb-4">
          <UserIcon className="h-5 w-5 text-blue-400" />
          <h2 className="text-lg font-semibold text-white">Profile Information</h2>
        </div>

        <AvatarUpload
          supabaseUserId={authUser.id}
          avatarUrl={account.profile?.avatarUrl ?? null}
          displayName={account.profile?.displayName ?? 'SyncRoom User'}
          onAvatarChange={handleAvatarChange}
        />

        <form onSubmit={handleSaveProfile} className="mt-8 space-y-4" noValidate>
          {profileMessage && (
            <div
              role="alert"
              className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-sm ${
                profileMessage.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/30 bg-red-500/10 text-red-200'
              }`}
            >
              {profileMessage.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              )}
              <span>{profileMessage.text}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settings-display-name">Display Name</Label>
              <Input
                id="settings-display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={savingProfile}
                maxLength={64}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-username">Username</Label>
              <Input
                id="settings-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={savingProfile}
                maxLength={20}
              />
              {usernameStatus === 'checking' && (
                <p className="text-xs text-slate-400">Checking availability...</p>
              )}
              {usernameStatus === 'available' && (
                <p className="text-xs text-emerald-400">Username is available.</p>
              )}
              {usernameStatus === 'taken' && (
                <p className="text-xs text-red-400">Username is already taken.</p>
              )}
              {usernameStatus === 'invalid' && (
                <p className="text-xs text-red-400">
                  3–20 chars: letters, numbers, underscores only.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settings-bio">Bio</Label>
            <textarea
              id="settings-bio"
              rows={3}
              maxLength={500}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              disabled={savingProfile}
              placeholder="Tell listeners about your music taste..."
              className="w-full rounded-xl border border-slate-700/80 bg-[#060a18]/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:opacity-50"
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={savingProfile || usernameStatus === 'taken'}>
              {savingProfile ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Save Profile
                </>
              )}
            </Button>
          </div>
        </form>
      </Card>

      {/* Preferences */}
      <Card className="p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-2.5 border-b border-slate-800/80 pb-4">
          <Sliders className="h-5 w-5 text-violet-400" />
          <h2 className="text-lg font-semibold text-white">Preferences</h2>
        </div>

        <form onSubmit={handleSavePreferences} className="space-y-5">
          {prefsMessage && (
            <div
              role="alert"
              className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-sm ${
                prefsMessage.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/30 bg-red-500/10 text-red-200'
              }`}
            >
              <span>{prefsMessage.text}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pref-theme">Theme</Label>
              <select
                id="pref-theme"
                value={theme}
                onChange={(e) => setTheme(e.target.value as ThemePreference)}
                className="flex h-11 w-full rounded-xl border border-slate-700/80 bg-[#060a18]/90 px-3.5 text-sm text-slate-100 focus-visible:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30"
              >
                <option value="dark">Dark (Default)</option>
                <option value="system">System</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pref-visibility">Profile Visibility</Label>
              <select
                id="pref-visibility"
                value={profileVisibility}
                onChange={(e) => setProfileVisibility(e.target.value as ProfileVisibility)}
                className="flex h-11 w-full rounded-xl border border-slate-700/80 bg-[#060a18]/90 px-3.5 text-sm text-slate-100 focus-visible:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30"
              >
                <option value="PUBLIC">Public</option>
                <option value="MEMBERS_ONLY">Members Only</option>
                <option value="PRIVATE">Private</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <label className="flex items-center gap-3 text-sm text-slate-200">
              <input
                type="checkbox"
                checked={notificationsEnabled}
                onChange={(e) => setNotificationsEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 accent-blue-500"
              />
              Enable account notifications
            </label>

            <label className="flex items-center gap-3 text-sm text-slate-200">
              <input
                type="checkbox"
                checked={compactMode}
                onChange={(e) => setCompactMode(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 accent-violet-500"
              />
              Use compact display layout
            </label>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={savingPrefs}>
              {savingPrefs ? 'Saving...' : 'Save Preferences'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Password Change (Supabase Auth) */}
      <Card className="p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-2.5 border-b border-slate-800/80 pb-4">
          <KeyRound className="h-5 w-5 text-blue-400" />
          <h2 className="text-lg font-semibold text-white">Change Password</h2>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-4" noValidate>
          {passwordMessage && (
            <div
              role="alert"
              className={`rounded-xl border p-3.5 text-sm ${
                passwordMessage.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/30 bg-red-500/10 text-red-200'
              }`}
            >
              {passwordMessage.text}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settings-new-password">New Password</Label>
              <Input
                id="settings-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min. 8 chars, A-Z, a-z, 0-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-confirm-password">Confirm New Password</Label>
              <Input
                id="settings-confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="outline" disabled={savingPassword}>
              {savingPassword ? 'Updating...' : 'Update Password'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Danger Zone: Account Deletion */}
      <Card className="border-red-500/30 p-6 sm:p-8">
        <div className="mb-4 flex items-center gap-2.5 border-b border-red-500/20 pb-4">
          <Trash2 className="h-5 w-5 text-red-400" />
          <h2 className="text-lg font-semibold text-red-300">Danger Zone</h2>
        </div>

        <p className="text-sm text-slate-400">
          Deleting your account permanently removes your profile, memberships, avatar files,
          and Supabase authentication account. Rooms you own must be transferred or deleted
          first.
        </p>

        <form onSubmit={handleDeleteAccount} className="mt-5 space-y-4">
          {deleteError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200"
            >
              {deleteError}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="delete-confirmation">
              Type <span className="font-mono text-red-300">DELETE MY ACCOUNT</span> to confirm
            </Label>
            <Input
              id="delete-confirmation"
              value={deleteConfirmation}
              onChange={(e) => setDeleteConfirmation(e.target.value)}
              placeholder="DELETE MY ACCOUNT"
              disabled={deleting}
            />
          </div>

          <Button
            type="submit"
            disabled={deleting || deleteConfirmation !== 'DELETE MY ACCOUNT'}
            className="bg-red-600 text-white hover:bg-red-500"
          >
            {deleting ? 'Deleting account...' : 'Delete My Account'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
