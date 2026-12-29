import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { validateEmail } from '@/utils/authValidation';

export function VerifyEmailPage() {
  const { user, resendVerificationEmail, loading } = useAuth();
  const [searchParams] = useSearchParams();
  const initialEmail = searchParams.get('email') || user?.email || '';
  const errorDescription = searchParams.get('error_description');

  const [email, setEmail] = useState(initialEmail);
  const [resendError, setResendError] = useState<string | null>(null);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isVerified = Boolean(user?.email_confirmed_at);

  async function handleResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResendError(null);
    setResendSuccess(false);

    const validationError = validateEmail(email);
    if (validationError) {
      setResendError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      await resendVerificationEmail(email);
      setResendSuccess(true);
    } catch (err) {
      setResendError(
        err instanceof Error
          ? err.message
          : 'Unable to resend verification email. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl items-center justify-center px-6 py-16 md:py-24">
      <Card className="w-full max-w-md p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400 ring-1 ring-blue-500/30">
            <MailCheck className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold text-white">Email Verification</h1>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
            Checking verification status...
          </div>
        ) : isVerified ? (
          <div className="space-y-5 text-center">
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-left text-sm text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <span>
                Your email <strong className="text-white">{user?.email}</strong> has been
                verified by Supabase.
              </span>
            </div>
            <Button asChild className="w-full">
              <Link to="/dashboard">Continue to Dashboard</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            {errorDescription ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{errorDescription}</span>
              </div>
            ) : (
              <p className="text-center text-sm text-slate-400">
                Your email address is not yet confirmed. Click the verification link in your
                inbox, or request a new one below.
              </p>
            )}

            {resendSuccess && (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>A new verification email has been sent.</span>
              </div>
            )}

            {resendError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{resendError}</span>
              </div>
            )}

            <form onSubmit={handleResend} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="verify-email">Email</Label>
                <Input
                  id="verify-email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Sending email...
                  </>
                ) : (
                  'Resend Verification Email'
                )}
              </Button>
            </form>

            <p className="text-center text-sm text-slate-400">
              <Link to="/login" className="font-medium text-blue-400 hover:text-blue-300">
                Back to Sign In
              </Link>
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
