import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Copy, KeyRound, Power, UserPlus, Users, Wand2 } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { ApiError, fieldErrors } from '../lib/api';
import { fmtRelative } from '../lib/format';
import { useCreateUser, useUpdateUser, useUsers } from '../lib/queries';
import { ROLE_LABEL, type ManagedUser, type Role } from '../lib/types';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { Card, EmptyState, ErrorNote, Field, PageHeader, Spinner, cx } from '../components/ui';
import { LoadError, PageSkeleton } from './shared';

const ROLE_HELP: Record<Role, string> = {
  admin: 'Everything, including users and the activity log',
  editor: 'Add, edit, renew and delete licenses',
  viewer: 'Read-only access',
};

/** Random 20-character password from the browser's cryptographic RNG. */
function generatePassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#%*-_';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function UserForm({ open, onClose, user }: { open: boolean; onClose: () => void; user: ManagedUser | null }) {
  const create = useCreateUser();
  const update = useUpdateUser();
  const toast = useToast();
  const { user: me } = useAuth();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('viewer');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (!open) return;
    setEmail(user?.email ?? '');
    setName(user?.name ?? '');
    setRole(user?.role ?? 'viewer');
    setPassword('');
    create.reset();
    update.reset();
  }, [open, user]);

  const mutation = user ? update : create;
  const errs = fieldErrors(mutation.error);
  const general = mutation.error instanceof ApiError && !mutation.error.fields.length ? mutation.error.message : null;
  const isSelf = !!user && user.id === me?.id;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (user) {
        await update.mutateAsync({
          id: user.id,
          name: name.trim() !== user.name ? name.trim() : undefined,
          role: !isSelf && role !== user.role ? role : undefined,
          password: password || undefined,
        });
        toast({ tone: 'success', title: 'Account updated', message: password ? 'Password reset: they were signed out everywhere.' : undefined });
      } else {
        await create.mutateAsync({ email: email.trim(), name: name.trim(), role, password });
        toast({ tone: 'success', title: 'Account created', message: `Share the password with ${name.trim()} privately.` });
      }
      onClose();
    } catch {
      /* inline */
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={user ? 'Edit account' : 'New account'}
      subtitle={user ? user.email : 'There is no public sign-up. Accounts are created here.'}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="user-form" disabled={mutation.isPending}>
            {mutation.isPending && <Spinner />} {user ? 'Save' : 'Create account'}
          </button>
        </>
      }
    >
      <form id="user-form" onSubmit={submit} className="space-y-4" noValidate>
        {general && <ErrorNote>{general}</ErrorNote>}
        {!user && (
          <Field label="E-mail" error={errs.email} htmlFor="u-email">
            <input id="u-email" className="input" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} data-autofocus />
          </Field>
        )}
        <Field label="Name" error={errs.name} htmlFor="u-name">
          <input id="u-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} data-autofocus={user ? true : undefined} />
        </Field>
        <div>
          <span className="label">Role</span>
          <div className="grid gap-2 sm:grid-cols-3">
            {(['viewer', 'editor', 'admin'] as Role[]).map((r) => (
              <button
                key={r}
                type="button"
                disabled={isSelf}
                onClick={() => setRole(r)}
                className={cx(
                  'rounded-xl border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                  role === r ? 'border-brand-indigo/60 bg-brand-indigo/10' : 'border-white/[0.08] bg-white/[0.02] hover:border-white/15',
                )}
                aria-pressed={role === r}
              >
                <span className="block text-sm font-medium text-fg">{ROLE_LABEL[r]}</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-fg-subtle">{ROLE_HELP[r]}</span>
              </button>
            ))}
          </div>
          {isSelf && <p className="mt-1.5 text-xs text-fg-subtle">You cannot change your own role.</p>}
        </div>
        <Field
          label={user ? 'Reset password (optional)' : 'Temporary password'}
          error={errs.password}
          hint="At least 12 characters. They can change it under Account."
          htmlFor="u-pass"
        >
          <div className="flex gap-2">
            <input id="u-pass" className="input font-mono" type="text" autoComplete="new-password" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} />
            <button type="button" className="btn btn-ghost px-3" onClick={() => setPassword(generatePassword())} title="Generate a strong password" aria-label="Generate password">
              <Wand2 className="size-4" />
            </button>
            <button type="button" className="btn btn-ghost px-3" disabled={!password} onClick={() => void navigator.clipboard?.writeText(password)} title="Copy" aria-label="Copy password">
              <Copy className="size-4" />
            </button>
          </div>
        </Field>
      </form>
    </Modal>
  );
}

export function UsersPage() {
  const { data: users, isPending, error, refetch } = useUsers();
  const { user: me } = useAuth();
  const update = useUpdateUser();
  const toast = useToast();
  const [editing, setEditing] = useState<ManagedUser | null>(null);
  const [open, setOpen] = useState(false);

  if (isPending) return <PageSkeleton />;
  if (error || !users) return <LoadError error={error} onRetry={() => void refetch()} />;

  const toggleActive = async (u: ManagedUser) => {
    try {
      await update.mutateAsync({ id: u.id, isActive: !u.isActive });
      toast({ tone: 'success', title: u.isActive ? 'Account disabled' : 'Account enabled', message: u.isActive ? `${u.name} was signed out everywhere.` : undefined });
    } catch (err) {
      toast({ tone: 'error', title: 'Could not update account', message: err instanceof ApiError ? err.message : undefined });
    }
  };

  return (
    <>
      <PageHeader
        title="Users"
        subtitle="Who can sign in, and what they can do"
        actions={
          <motion.button
            whileTap={{ scale: 0.97 }}
            className="btn btn-primary"
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <UserPlus className="size-4" /> New account
          </motion.button>
        }
      />
      <Card className="overflow-hidden">
        {users.length === 0 ? (
          <EmptyState icon={Users} title="No accounts" />
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {users.map((u, i) => (
              <motion.li
                key={u.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03 }}
                className={cx('flex flex-wrap items-center gap-4 px-5 py-4', !u.isActive && 'opacity-55')}
              >
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-blue/80 to-brand-violet/80 text-sm font-bold text-white">
                  {u.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium text-fg">
                    {u.name}
                    {u.id === me?.id && <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-fg-muted">You</span>}
                    {!u.isActive && <span className="rounded-full bg-critical/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-fg">Disabled</span>}
                  </p>
                  <p className="truncate text-xs text-fg-subtle">{u.email}</p>
                </div>
                <div className="w-28 text-sm text-fg-muted">{ROLE_LABEL[u.role]}</div>
                <div className="w-44 text-xs text-fg-subtle">{u.lastLoginAt ? `Signed in ${fmtRelative(u.lastLoginAt)}` : 'Never signed in'}</div>
                <div className="flex gap-1">
                  <button
                    className="rounded-lg p-2 text-fg-muted transition-colors hover:bg-white/[0.07] hover:text-fg"
                    onClick={() => {
                      setEditing(u);
                      setOpen(true);
                    }}
                    title="Edit or reset password"
                    aria-label={`Edit ${u.name}`}
                  >
                    <KeyRound className="size-4" />
                  </button>
                  {u.id !== me?.id && (
                    <button
                      className={cx('rounded-lg p-2 transition-colors hover:bg-white/[0.07]', u.isActive ? 'text-fg-muted hover:text-critical' : 'text-fg-muted hover:text-good')}
                      onClick={() => void toggleActive(u)}
                      title={u.isActive ? 'Disable account' : 'Enable account'}
                      aria-label={u.isActive ? `Disable ${u.name}` : `Enable ${u.name}`}
                    >
                      <Power className="size-4" />
                    </button>
                  )}
                </div>
              </motion.li>
            ))}
          </ul>
        )}
      </Card>
      <UserForm open={open} onClose={() => setOpen(false)} user={editing} />
    </>
  );
}
