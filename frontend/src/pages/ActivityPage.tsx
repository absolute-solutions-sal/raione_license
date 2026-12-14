import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  FilePlus2,
  FileX2,
  History,
  KeyRound,
  LogIn,
  LogOut,
  Pencil,
  RefreshCw,
  ShieldAlert,
  Upload,
  UserCog,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { fmtDateTime, fmtRelative } from '../lib/format';
import { useAudit } from '../lib/queries';
import type { AuditEntry } from '../lib/types';
import { Card, EmptyState, PageHeader, Spinner, cx } from '../components/ui';
import { LoadError, PageSkeleton } from './shared';

const ACTIONS: Record<string, { icon: LucideIcon; tone: string }> = {
  'auth.login': { icon: LogIn, tone: 'var(--color-good)' },
  'auth.logout': { icon: LogOut, tone: 'var(--color-fg-subtle)' },
  'auth.login_failed': { icon: ShieldAlert, tone: 'var(--color-critical)' },
  'auth.password_changed': { icon: KeyRound, tone: 'var(--color-brand-indigo)' },
  'license.created': { icon: FilePlus2, tone: 'var(--color-incoming)' },
  'license.updated': { icon: Pencil, tone: 'var(--color-brand-indigo)' },
  'license.renewed': { icon: RefreshCw, tone: 'var(--color-good)' },
  'license.deleted': { icon: FileX2, tone: 'var(--color-critical)' },
  'license.imported': { icon: Upload, tone: 'var(--color-incoming)' },
  'user.created': { icon: UserPlus, tone: 'var(--color-brand-indigo)' },
  'user.updated': { icon: UserCog, tone: 'var(--color-brand-indigo)' },
};

function Changes({ changes }: { changes: unknown }) {
  if (!changes || typeof changes !== 'object') return null;
  const entries = Object.entries(changes as Record<string, unknown>);
  if (!entries.length) return null;
  return (
    <dl className="mt-2 grid gap-x-4 gap-y-1 rounded-xl border border-white/[0.06] bg-black/20 p-3 text-xs sm:grid-cols-[10rem_1fr]">
      {entries.map(([k, v]) => {
        const isDiff = Array.isArray(v) && v.length === 2;
        const show = (x: unknown) => (x === null || x === undefined || x === '' ? '—' : typeof x === 'object' ? JSON.stringify(x) : String(x));
        return (
          <div key={k} className="contents">
            <dt className="truncate font-medium text-fg-muted">{k}</dt>
            <dd className="break-words text-fg">
              {isDiff ? (
                <>
                  <span className="text-fg-subtle line-through decoration-fg-subtle/50">{show(v[0])}</span>
                  <span className="mx-1.5 text-fg-subtle">→</span>
                  {show(v[1])}
                </>
              ) : (
                show(v)
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function EntryRow({ e, index }: { e: AuditEntry; index: number }) {
  const [open, setOpen] = useState(false);
  const meta = ACTIONS[e.action] ?? { icon: History, tone: 'var(--color-fg-subtle)' };
  const hasChanges = !!e.changes && typeof e.changes === 'object' && Object.keys(e.changes as object).length > 0;
  return (
    <motion.li initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * 0.015, 0.3) }} className="relative pl-12">
      <span className="absolute left-[19px] top-0 h-full w-px bg-white/[0.06]" aria-hidden />
      <span
        className="absolute left-2 top-3 grid size-[26px] place-items-center rounded-lg border border-white/10 bg-ink-850"
        style={{ boxShadow: `0 0 16px -4px ${meta.tone}` }}
        aria-hidden
      >
        <meta.icon className="size-3.5" style={{ color: meta.tone }} />
      </span>
      <div className="rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.025]">
        <button
          className={cx('flex w-full items-start justify-between gap-3 text-left', !hasChanges && 'cursor-default')}
          onClick={() => hasChanges && setOpen((o) => !o)}
          aria-expanded={hasChanges ? open : undefined}
        >
          <div className="min-w-0">
            <p className="text-sm text-fg">{e.summary ?? e.action}</p>
            <p className="mt-0.5 text-xs text-fg-subtle">
              {e.userEmail ?? 'system'}
              {e.ip ? ` · ${e.ip}` : ''} · <time dateTime={e.at} title={fmtDateTime(e.at)}>{fmtRelative(e.at)}</time>
            </p>
          </div>
          {hasChanges && <ChevronDown className={cx('mt-0.5 size-4 shrink-0 text-fg-subtle transition-transform', open && 'rotate-180')} aria-hidden />}
        </button>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <Changes changes={e.changes} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.li>
  );
}

export function ActivityPage() {
  const audit = useAudit();
  if (audit.isPending) return <PageSkeleton />;
  if (audit.error) return <LoadError error={audit.error} onRetry={() => void audit.refetch()} />;
  const entries = audit.data.pages.flatMap((p) => p.entries);

  return (
    <>
      <PageHeader title="Activity" subtitle="Every sign-in and every change, newest first. This log cannot be edited." />
      <Card className="p-3 sm:p-4">
        {entries.length === 0 ? (
          <EmptyState icon={History} title="No activity yet" />
        ) : (
          <ul>
            {entries.map((e, i) => (
              <EntryRow key={e.id} e={e} index={i} />
            ))}
          </ul>
        )}
        {audit.hasNextPage && (
          <div className="flex justify-center pt-3">
            <button className="btn btn-ghost" onClick={() => void audit.fetchNextPage()} disabled={audit.isFetchingNextPage}>
              {audit.isFetchingNextPage && <Spinner />} Load older
            </button>
          </div>
        )}
      </Card>
    </>
  );
}
