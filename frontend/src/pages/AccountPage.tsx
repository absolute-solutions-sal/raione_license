import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { ApiError, fieldErrors } from '../lib/api';
import { useChangePassword } from '../lib/queries';
import { ROLE_LABEL } from '../lib/types';
import { useToast } from '../components/Toast';
import { Card, CardHeader, ErrorNote, Field, PageHeader, Spinner } from '../components/ui';

/** Rough strength estimate for feedback only; the server enforces the real rules. */
function strength(pw: string): { score: number; label: string } {
  if (!pw) return { score: 0, label: '' };
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/\d/.test(pw)) pool += 10;
  if (/[^a-zA-Z\d]/.test(pw)) pool += 32;
  const bits = pw.length * Math.log2(Math.max(pool, 1));
  if (pw.length < 12) return { score: 1, label: 'Too short' };
  if (bits < 60) return { score: 2, label: 'Fair' };
  if (bits < 80) return { score: 3, label: 'Good' };
  return { score: 4, label: 'Strong' };
}
const STRENGTH_COLOR = ['', 'var(--color-critical)', 'var(--color-serious)', 'var(--color-warning)', 'var(--color-good)'];

export function AccountPage() {
  const { user } = useAuth();
  const change = useChangePassword();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const s = strength(next);
  const errs = fieldErrors(change.error);
  const apiError = change.error instanceof ApiError && !change.error.fields.length ? change.error.message : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (next.length < 12) return setLocalError('Use at least 12 characters.');
    if (next !== confirm) return setLocalError('The new passwords do not match.');
    try {
      await change.mutateAsync({ currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setConfirm('');
      toast({ tone: 'success', title: 'Password changed', message: 'Your other devices were signed out.' });
    } catch {
      /* inline */
    }
  };

  if (!user) return null;
  return (
    <>
      <PageHeader title="Account" subtitle="Your profile and password" />
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card className="p-6">
          <div className="flex items-center gap-4">
            <div className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-blue to-brand-violet text-xl font-bold text-white shadow-[0_0_30px_-6px_rgba(85,114,252,0.8)]">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold text-fg">{user.name}</p>
              <p className="truncate text-sm text-fg-muted">{user.email}</p>
            </div>
          </div>
          <dl className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-fg-muted">Role</dt>
              <dd className="text-fg">{ROLE_LABEL[user.role]}</dd>
            </div>
          </dl>
          <div className="mt-6 flex items-start gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 text-xs text-fg-muted">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-good" aria-hidden />
            You are signed out automatically after a period of inactivity. Sessions never last longer than the limit set on the server.
          </div>
        </Card>

        <Card delay={0.06}>
          <CardHeader title={<span className="flex items-center gap-2"><KeyRound className="size-4 text-brand-blue" aria-hidden /> Change password</span>} subtitle="Changing it signs out every other device" />
          <form onSubmit={submit} className="space-y-4 p-5" noValidate>
            {(localError || apiError) && <ErrorNote>{localError ?? apiError}</ErrorNote>}
            <Field label="Current password" error={errs.currentPassword} htmlFor="pw-current">
              <input id="pw-current" className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} maxLength={256} />
            </Field>
            <Field label="New password" error={errs.newPassword} hint="At least 12 characters. A short sentence works well." htmlFor="pw-new">
              <input id="pw-new" className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} maxLength={128} />
            </Field>
            {next && (
              <div className="-mt-2 flex items-center gap-3" aria-live="polite">
                <div className="flex flex-1 gap-1">
                  {[1, 2, 3, 4].map((i) => (
                    <motion.span
                      key={i}
                      className="h-1 flex-1 rounded-full"
                      animate={{ backgroundColor: i <= s.score ? STRENGTH_COLOR[s.score] : 'rgba(255,255,255,0.08)' }}
                    />
                  ))}
                </div>
                <span className="w-16 text-right text-xs text-fg-muted">{s.label}</span>
              </div>
            )}
            <Field label="Repeat new password" htmlFor="pw-confirm">
              <input id="pw-confirm" className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} maxLength={128} />
            </Field>
            <div className="flex justify-end pt-1">
              <button className="btn btn-primary" disabled={change.isPending || !current || !next || !confirm}>
                {change.isPending && <Spinner />} Update password
              </button>
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}
