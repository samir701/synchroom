import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { validateLoginForm } from '@/utils/authValidation';

interface LocationState {
  from?: string;
}

export function LoginPage() {
  const { signIn, isConfigured } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as LocationState | null)?.from || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const validation = validateLoginForm({ email, password });
    setFieldErrors(validation.errors);
    if (!validation.valid) return;

    setSubmitting(true);
    try {
      await signIn(email, password);
      navigate(from, { replace: true });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to sign in. Please try again.';
      if (message.toLowerCase().includes('email not confirmed')) {
        setFormError(
          'Your email address has not been verified yet. Please check your inbox or request a new verification email.',
        );
      } else if (message.toLowerCase().includes('invalid login credentials')) {
        setFormError('Invalid email or password.');
      } else {
        setFormError(message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_0.82fr] lg:gap-16 lg:py-16">
      <section className="hidden max-w-xl lg:block"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E8AA78]">Back to the room</p><h2 className="mt-5 text-5xl font-medium leading-[1.05] tracking-tight">Your people.<br /><span className="text-[#78A9E8]">Your next track.</span></h2><p className="mt-5 max-w-md text-base leading-7 text-[#A5B1BC]">Sign in to find your rooms, carry on the queue, and listen together in real time.</p><div className="mt-10 flex items-center gap-3 border-t border-white/10 pt-5 text-sm text-[#7D8994]"><span className="h-2 w-2 rounded-full bg-[#E8AA78]" />A shared listening space, ready when you are</div></section><Card className="w-full max-w-md justify-self-center border-white/10 bg-[#19232D] p-6 sm:p-8 lg:justify-self-end">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500/20 to-violet-500/20 text-blue-400 ring-1 ring-blue-500/30">
            <LogIn className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold text-white">Welcome back</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Sign in to your SyncRoom account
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
          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email</Label>
            <Input
              id="login-email"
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
            <div className="flex items-center justify-between">
              <Label htmlFor="login-password">Password</Label>
              <Link
                to="/forgot-password"
                className="text-xs text-blue-400 hover:text-blue-300"
              >
                Forgot password?
              </Link>
            </div>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
            />
            {fieldErrors.password && (
              <p className="text-xs text-red-400">{fieldErrors.password}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in...
              </>
            ) : (
              'Sign In'
            )}
          </Button>
        </form>

        <div className="mt-6 space-y-2 text-center text-sm text-slate-400">
          <p>
            Don&apos;t have an account?{' '}
            <Link to="/register" className="font-medium text-blue-400 hover:text-blue-300">
              Create one
            </Link>
          </p>
          <p>
            Need a new verification link?{' '}
            <Link to="/verify-email" className="text-xs text-slate-300 underline hover:text-white">
              Verify email
            </Link>
          </p>
        </div>
      </Card>
    </div>
  );
}

