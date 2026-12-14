import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { ApiError } from '../lib/api';
import { Aurora } from '../components/Aurora';
import { ErrorNote, Spinner } from '../components/ui';

export function LoginPage() {
  const { user, login, expired } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  if (user) return <Navigate to={from.startsWith('/') && !from.startsWith('//') ? from : '/'} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your e-mail and password.');
      setAttempt((a) => a + 1);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      navigate(from.startsWith('/') && !from.startsWith('//') ? from : '/', { replace: true });
    } catch (err) {
      setPassword('');
      setError(err instanceof ApiError ? err.message : 'Sign-in failed. Try again.');
      setAttempt((a) => a + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      <Aurora intense />

      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-[420px]"
      >
        <motion.div
          className="mb-8 flex justify-center"
          animate={{ y: [0, -6, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        >
          <img src="/logo.png" alt="rAIone — App Development" className="w-56 drop-shadow-[0_0_32px_rgba(85,114,252,0.55)] sm:w-64" />
        </motion.div>

        <div className="glass relative overflow-hidden rounded-3xl p-7 sm:p-8">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-blue/80 to-transparent" />
          <div className="pointer-events-none absolute -right-24 -top-24 size-48 rounded-full bg-brand-violet/20 blur-3xl" />

          <h1 className="font-display text-2xl font-semibold tracking-tight">
            <span className="text-gradient">License dashboard</span>
          </h1>
          <p className="mt-1 text-sm text-fg-muted">Sign in to track licenses, sales and renewals.</p>

          {expired && !error && (
            <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-fg-muted">
              Your session ended. Please sign in again.
            </div>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            {error && <ErrorNote key={attempt}>{error}</ErrorNote>}

            <div>
              <label htmlFor="email" className="label">
                E-mail
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
                <input
                  id="email"
                  type="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="input pl-9"
                  placeholder="you@raione.net"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={254}
                  autoFocus
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="label">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
                <input
                  id="password"
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="input px-9"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={256}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-fg-subtle hover:text-fg"
                  aria-label={show ? 'Hide password' : 'Show password'}
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <motion.button whileTap={{ scale: 0.98 }} type="submit" className="btn btn-primary group mt-2 w-full py-3" disabled={busy}>
              {busy ? <Spinner /> : null}
              {busy ? 'Signing in…' : 'Sign in'}
              {!busy && <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />}
            </motion.button>
          </form>
        </div>

        <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-fg-subtle">
          <ShieldCheck className="size-3.5 text-good" aria-hidden />
          Private system · sign-ins and changes are logged
        </p>
      </motion.div>
    </div>
  );
}
