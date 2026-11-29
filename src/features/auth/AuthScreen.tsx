import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { BrandMark } from '../../components/common/BrandMark';
import { authService } from '../../services/authService';

type AuthMode = 'login' | 'register' | 'reset' | 'update-password';

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function AuthScreen() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isConfigured } = useAuth();

  const paramMode = searchParams.get('mode');
  const initialMode: AuthMode =
    paramMode === 'register' || paramMode === 'reset' || paramMode === 'update-password'
      ? paramMode
      : 'login';

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setInfoMsg(null);
    setSearchParams({ mode: nextMode });
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!isConfigured) {
      setErrorMsg('Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.');
      return;
    }
    setSubmitting(true);
    try {
      await authService.signInWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!isConfigured) {
      setErrorMsg('Supabase is not configured yet. Configure .env.local first.');
      return;
    }

    if (mode !== 'update-password' && !isValidEmail(email)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if ((mode === 'register' || mode === 'update-password') && password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    if (mode === 'login' && password.length === 0) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await authService.signInWithEmail(email, password);
        navigate('/', { replace: true });
      } else if (mode === 'register') {
        const result = await authService.signUpWithEmail({
          email,
          password,
          displayName,
        });
        if (result.session) {
          navigate('/onboarding', { replace: true });
        } else {
          setInfoMsg(
            'Account created. Check your email inbox for the verification link before signing in.'
          );
        }
      } else if (mode === 'reset') {
        await authService.resetPassword(email);
        setInfoMsg(
          'If an account matches that email, a password reset link has been sent.'
        );
      } else if (mode === 'update-password') {
        await authService.updatePassword(password);
        setInfoMsg('Your password has been updated.');
        navigate('/', { replace: true });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Authentication failed. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const titleByMode: Record<AuthMode, string> = {
    login: 'Sign in to TaskQuest',
    register: 'Create your account',
    reset: 'Reset your password',
    'update-password': 'Set a new password',
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-bg-base px-4 py-8 text-text-primary">
      <div className="mx-auto w-full max-w-md">
        <Link
          to="/welcome"
          className="mb-6 inline-flex min-h-[44px] items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </Link>

        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-sm sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <BrandMark size={36} />
            <div>
              <h1 className="text-xl font-bold tracking-tight">{titleByMode[mode]}</h1>
              <p className="text-xs text-text-secondary">Plan. Complete. Level Up.</p>
            </div>
          </div>

          {!isConfigured && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-200"
            >
              <p className="font-semibold">Supabase setup required</p>
              <p className="mt-1 text-amber-200/90">
                Copy <code className="rounded bg-black/30 px-1 py-0.5">.env.example</code> to{' '}
                <code className="rounded bg-black/30 px-1 py-0.5">.env.local</code> and add your{' '}
                <code className="rounded bg-black/30 px-1 py-0.5">VITE_SUPABASE_URL</code> and{' '}
                <code className="rounded bg-black/30 px-1 py-0.5">VITE_SUPABASE_ANON_KEY</code>.
              </p>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-accent-green/30 bg-accent-green-muted p-3.5 text-sm text-accent-green"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{infoMsg}</span>
            </div>
          )}

          {(mode === 'login' || mode === 'register') && (
            <>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={submitting}
                className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-border-subtle bg-bg-elevated px-4 py-2.5 text-sm font-medium text-text-primary transition-colors hover:border-accent-purple/50 disabled:opacity-60"
              >
                <span>Continue with Google</span>
              </button>

              <div className="my-5 flex items-center gap-3 text-xs text-text-muted">
                <div className="h-px flex-1 bg-border-subtle" />
                <span>or with email</span>
                <div className="h-px flex-1 bg-border-subtle" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-display-name" className="mb-1.5 block text-sm font-medium">
                  Display name <span className="text-xs text-text-muted">(optional)</span>
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex"
                  className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3.5 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-purple focus:outline-none"
                />
              </div>
            )}

            {mode !== 'update-password' && (
              <div>
                <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium">
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3.5 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-purple focus:outline-none"
                />
              </div>
            )}

            {mode !== 'reset' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-sm font-medium">
                    {mode === 'update-password' ? 'New password' : 'Password'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-xs font-medium text-accent-purple hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-base px-3.5 py-2 pr-11 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-purple focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-text-secondary hover:text-text-primary"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {(mode === 'register' || mode === 'update-password') && (
                  <p className="mt-1.5 text-xs text-text-muted">
                    Use at least 8 characters with a mix of letters and numbers.
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-accent-purple px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-purple-hover disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>
                {mode === 'login' && 'Sign In'}
                {mode === 'register' && 'Create Account'}
                {mode === 'reset' && 'Send Reset Link'}
                {mode === 'update-password' && 'Save New Password'}
              </span>
            </button>
          </form>

          <div className="mt-6 border-t border-border-subtle pt-4 text-center text-sm text-text-secondary">
            {mode === 'login' && (
              <p>
                New to TaskQuest?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-semibold text-accent-purple hover:underline"
                >
                  Create an account
                </button>
              </p>
            )}
            {(mode === 'register' || mode === 'reset') && (
              <p>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-accent-purple hover:underline"
                >
                  Sign in
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
