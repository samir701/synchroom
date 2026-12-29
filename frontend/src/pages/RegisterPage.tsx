import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { validateRegistrationForm } from '@/utils/authValidation';

export function RegisterPage() {
  const { signUp, isConfigured } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const validation = validateRegistrationForm({
      email,
      password,
      confirmPassword,
      username,
    });
    setFieldErrors(validation.errors);
    if (!validation.valid) return;

    setSubmitting(true);
    try {
      const result = await signUp({
        email,
        password,
        displayName,
        username,
      });

      if (result.requiresEmailVerification) {
        setVerificationSent(true);
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to register. Please try again.';
      if (message.toLowerCase().includes('already registered')) {
        setFormError('An account with this email address already exists.');
      } else {
        setFormError(message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (verificationSent) {
    return (
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_0.82fr] lg:gap-16 lg:py-16">
        <section className="hidden max-w-xl lg:block"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E8AA78]">Your listening space</p><h2 className="mt-5 text-5xl font-medium leading-[1.05] tracking-tight">Make the next<br /><span className="text-[#78A9E8]">song a group pick.</span></h2><p className="mt-5 max-w-md text-base leading-7 text-[#A5B1BC]">Create your SyncRoom account and invite friends to build a shared soundtrack together.</p></section><Card className="w-full max-w-md justify-self-center border-white/10 bg-[#19232D] p-6 text-center sm:p-8 lg:justify-self-end">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-white">Check your inbox</h1>
          <p className="mt-2 text-sm text-slate-400">
            We sent a verification link to <span className="font-medium text-slate-200">{email}</span>.
            Confirm your email address before signing in.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <Button asChild>
              <Link to="/login">Go to Sign In</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`/verify-email?email=${encodeURIComponent(email)}`}>
                Verification Status
              </Link>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_0.82fr] lg:gap-16 lg:py-16">
      <section className="hidden max-w-xl lg:block"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E8AA78]">Make space for music</p><h2 className="mt-5 text-5xl font-medium leading-[1.05] tracking-tight">The best sets<br /><span className="text-[#78A9E8]">happen together.</span></h2><p className="mt-5 max-w-md text-base leading-7 text-[#A5B1BC]">Create a SyncRoom account and start choosing the next track with your friends.</p></section><Card className="w-full max-w-md justify-self-center border-white/10 bg-[#19232D] p-6 sm:p-8 lg:justify-self-end">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500/20 to-violet-500/20 text-violet-400 ring-1 ring-violet-500/30">
            <UserPlus className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold text-white">Create your account</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Join SyncRoom and listen together anywhere
          </p>
        </div>

        {!isConfigured && (
          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Supabase is not configured yet. Add <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> to <code className="font-mono">frontend/.env</code>.
            </span>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="register-display-name">Display Name</Label>
              <Input
                id="register-display-name"
                type="text"
                placeholder="Alex Rivera"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="register-username">Username</Label>
              <Input
                id="register-username"
                type="text"
                placeholder="alex_beats"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={submitting}
              />
              {fieldErrors.username && (
                <p className="text-xs text-red-400">{fieldErrors.username}</p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="register-email">Email</Label>
            <Input
              id="register-email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
            />
            {fieldErrors.email && (
              <p className="text-xs text-red-400">{fieldErrors.email}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="register-password">Password</Label>
            <Input
              id="register-password"
              type="password"
              autoComplete="new-password"
              placeholder="Min. 8 chars, A-Z, a-z, 0-9"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
            />
            {fieldErrors.password && (
              <p className="text-xs text-red-400">{fieldErrors.password}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="register-confirm-password">Confirm Password</Label>
            <Input
              id="register-confirm-password"
              type="password"
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={submitting}
            />
            {fieldErrors.confirmPassword && (
              <p className="text-xs text-red-400">{fieldErrors.confirmPassword}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creating account...
              </>
            ) : (
              'Create Account'
            )}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-400">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-blue-400 hover:text-blue-300">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}

