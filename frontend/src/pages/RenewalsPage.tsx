import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { CalendarCheck, CalendarX2, History, Send, TriangleAlert } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { fmtDate, fmtMonth, fmtMonthYear, money } from '../lib/format';
import { canRenew, nextRenewal, parseIsoDate, primaryCurrency, startOfToday, type Renewal } from '../lib/licenses';
import { useLicenses, useRecentRenewals } from '../lib/queries';
import { CYCLE_LABEL, DIRECTION_LABEL, type Direction, type License } from '../lib/types';
import { RenewDialog, SendReminderDialog } from '../components/LicenseActions';
import { Card, DirectionTag, EmptyState, PageHeader, UrgencyBadge, cx } from '../components/ui';
import { LoadError, PageSkeleton } from './shared';

const RANGES = [
  { key: 30, label: '30 days' },
  { key: 90, label: '90 days' },
  { key: 365, label: '12 months' },
  { key: Infinity, label: 'All' },
] as const;

type Item = { l: License; r: Renewal };

function Segmented<T extends string | number>({ value, options, onChange, id }: { value: T; options: readonly { key: T; label: string }[]; onChange: (v: T) => void; id: string }) {
  return (
    <div className="flex rounded-xl border border-white/[0.08] bg-white/[0.02] p-1" role="radiogroup">
      {options.map((o) => (
        <button
          key={String(o.key)}
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onChange(o.key)}
          className={cx('relative rounded-lg px-3 py-1.5 text-xs font-medium transition-colors', value === o.key ? 'text-fg' : 'text-fg-muted hover:text-fg')}
        >
          {value === o.key && <motion.span layoutId={id} className="absolute inset-0 rounded-lg bg-white/[0.08]" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function RenewalsPage() {
  const { data: licenses, isPending, error, refetch } = useLicenses();
  const { can } = useAuth();
  const canEdit = can('admin', 'editor');
  const [renewing, setRenewing] = useState<License | null>(null);
  const [emailing, setEmailing] = useState<License | null>(null);
  const recent = useRecentRenewals(8);
  const [range, setRange] = useState<number>(90);
  const [dir, setDir] = useState<'all' | Direction>('all');
  const today = startOfToday();

  const model = useMemo(() => {
    if (!licenses) return null;
    const scoped = licenses.filter((l) => l.status === 'active' && (dir === 'all' || l.direction === dir));
    const withDates = scoped.map((l) => ({ l, r: nextRenewal(l, today) }));
    const overdue = withDates.filter((x): x is Item => !!x.r?.overdue).sort((a, b) => a.r.days - b.r.days);
    const upcoming = withDates.filter((x): x is Item => !!x.r && !x.r.overdue && x.r.days <= range).sort((a, b) => a.r.days - b.r.days);
    const unscheduled = withDates.filter((x) => !x.r).map((x) => x.l);
    const months = new Map<string, { date: Date; items: Item[] }>();
    for (const it of upcoming) {
      const key = `${it.r.date.getFullYear()}-${it.r.date.getMonth()}`;
      const m = months.get(key) ?? { date: new Date(it.r.date.getFullYear(), it.r.date.getMonth(), 1), items: [] };
      m.items.push(it);
      months.set(key, m);
    }
    return { overdue, upcoming, unscheduled, months: [...months.values()] };
  }, [licenses, range, dir]);

  if (isPending) return <PageSkeleton />;
  if (error || !licenses || !model) return <LoadError error={error} onRetry={() => void refetch()} />;
  const currency = primaryCurrency(licenses);

  const Row = ({ it, index }: { it: Item; index: number }) => (
    <motion.li
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: Math.min(index * 0.03, 0.4) }}
      className="group relative flex items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-white/[0.03] sm:gap-4 sm:px-3"
    >
      <div className="grid w-12 shrink-0 place-items-center rounded-xl border border-white/[0.07] bg-white/[0.03] py-1.5 text-center">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-fg-subtle">{fmtMonth(it.r.date)}</span>
        <span className="tabular -mt-0.5 text-lg font-semibold leading-tight text-fg">{it.r.date.getDate()}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-fg">
          {it.l.name}
          {it.l.lastRenewedOn && <span className="ml-2 hidden text-[11px] font-normal text-fg-subtle sm:inline">renewed {fmtDate(parseIsoDate(it.l.lastRenewedOn))}</span>}
        </p>
        <p className="flex items-center gap-2 truncate text-xs text-fg-subtle">
          <DirectionTag direction={it.l.direction} />
          <span aria-hidden>·</span> {it.l.product}
          {it.l.billingCycle && (
            <>
              <span aria-hidden>·</span> {CYCLE_LABEL[it.l.billingCycle]}
            </>
          )}
        </p>
        <div className="mt-1.5 flex items-center gap-2 sm:hidden">
          <UrgencyBadge renewal={it.r} />
          {it.l.amount !== null && <span className="tabular text-xs text-fg-muted">{money(it.l.amount, it.l.currency)}</span>}
        </div>
      </div>
      <div className="hidden text-right sm:block">
        <p className="tabular font-medium text-fg">{it.l.amount !== null ? money(it.l.amount, it.l.currency) : '—'}</p>
      </div>
      <div className="hidden w-36 shrink-0 justify-end sm:flex">
        <UrgencyBadge renewal={it.r} />
      </div>
      {canEdit && (
        <div className="flex shrink-0 items-center justify-end gap-1">
          <button
            onClick={() => setEmailing(it.l)}
            className="btn btn-ghost px-2.5 py-1.5 text-xs"
            title="E-mail a reminder about this renewal"
            aria-label={`E-mail a reminder about ${it.l.name}`}
          >
            <Send className="size-3.5" />
            <span className="hidden md:inline">E-mail</span>
          </button>
          {canRenew(it.l) && (
            <button
              onClick={() => setRenewing(it.l)}
              className="btn btn-ghost px-2.5 py-1.5 text-xs text-good"
              title="Record that this was renewed and move to the next date"
              aria-label={`Renew ${it.l.name}`}
            >
              <CalendarCheck className="size-3.5" />
              <span className="hidden sm:inline">Renew</span>
            </button>
          )}
        </div>
      )}
    </motion.li>
  );

  return (
    <>
      <PageHeader
        title="Renewals"
        subtitle="What renews when, so nothing lapses and every client is invoiced"
        actions={
          <>
            <Segmented
              id="dir-seg"
              value={dir}
              onChange={setDir}
              options={[
                { key: 'all', label: 'All' },
                { key: 'incoming', label: DIRECTION_LABEL.incoming },
                { key: 'outgoing', label: DIRECTION_LABEL.outgoing },
              ]}
            />
            <Segmented id="range-seg" value={range} onChange={setRange} options={RANGES} />
          </>
        }
      />

      {model.overdue.length > 0 && (
        <Card className="mb-4 border-critical/30 bg-critical/[0.06]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-5 pt-4">
            <TriangleAlert className="size-4 text-critical" aria-hidden />
            <h2 className="whitespace-nowrap text-[15px] font-semibold text-fg">Overdue · {model.overdue.length}</h2>
            <span className="basis-full text-xs text-fg-muted sm:basis-auto">The renewal date has passed. Press Renew once it is renewed, or change the date.</span>
          </div>
          <ul className="p-2">
            {model.overdue.map((it, i) => (
              <Row key={it.l.id} it={it} index={i} />
            ))}
          </ul>
        </Card>
      )}

      {model.months.length === 0 ? (
        <Card>
          <EmptyState icon={CalendarCheck} title="No renewals in this period">
            Try a longer range.
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-4">
          {model.months.map((m, mi) => {
            const inSum = m.items.filter((x) => x.l.direction === 'incoming' && x.l.currency === currency).reduce((s, x) => s + (x.l.amount ?? 0), 0);
            const outSum = m.items.filter((x) => x.l.direction === 'outgoing' && x.l.currency === currency).reduce((s, x) => s + (x.l.amount ?? 0), 0);
            return (
              <Card key={m.date.toISOString()} delay={mi * 0.05}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4">
                  <h2 className="font-display text-lg font-semibold text-fg">{fmtMonthYear(m.date)}</h2>
                  <p className="tabular text-xs text-fg-muted">
                    {m.items.length} renewal{m.items.length === 1 ? '' : 's'} · {DIRECTION_LABEL.incoming} {money(inSum, currency)} · {DIRECTION_LABEL.outgoing}{' '}
                    {money(outSum, currency)}
                  </p>
                </div>
                <ul className="p-2">
                  {m.items.map((it, i) => (
                    <Row key={it.l.id} it={it} index={i} />
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      {recent.data && recent.data.length > 0 && (
        <Card className="mt-4" delay={0.08}>
          <div className="flex items-center gap-2 px-5 pt-4">
            <History className="size-4 text-good" aria-hidden />
            <h2 className="text-[15px] font-semibold text-fg">Recently renewed</h2>
          </div>
          <ul className="divide-y divide-white/[0.05] px-5 pb-3 pt-2">
            {recent.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                <span className="tabular w-24 shrink-0 text-fg-muted">{fmtDate(parseIsoDate(r.renewedOn))}</span>
                {r.direction && <DirectionTag direction={r.direction} short />}
                <span className="min-w-0 flex-1 truncate text-fg">
                  {r.licenseName} <span className="text-fg-subtle">· {r.product}</span>
                </span>
                {r.amount !== null && <span className="tabular text-fg-muted">{money(r.amount, r.currency)}</span>}
                <span className="text-xs text-fg-subtle">
                  {r.nextDueDate ? `next ${fmtDate(parseIsoDate(r.nextDueDate))}` : 'no next date'}
                  {r.createdByName ? ` · by ${r.createdByName}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {model.unscheduled.length > 0 && (
        <Card className="mt-4" delay={0.1}>
          <div className="flex items-center gap-2 px-5 pt-4">
            <CalendarX2 className="size-4 text-fg-subtle" aria-hidden />
            <h2 className="text-[15px] font-semibold text-fg">No renewal schedule · {model.unscheduled.length}</h2>
          </div>
          <p className="px-5 pt-1 text-xs text-fg-muted">
            These have no renewal day or date yet.{' '}
            <Link to="/licenses?flag=no_schedule" className="text-fg underline-offset-2 hover:underline">
              Add one on the Licenses page
            </Link>
            .
          </p>
          <div className="flex flex-wrap gap-2 p-5 pt-3">
            {model.unscheduled.map((l) => (
              <span key={l.id} className="inline-flex items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5 text-xs text-fg-muted">
                <DirectionTag direction={l.direction} short />
                <span className="text-fg">{l.name}</span> · {l.product}
              </span>
            ))}
          </div>
        </Card>
      )}

      <RenewDialog open={!!renewing} license={renewing} onClose={() => setRenewing(null)} />
      <SendReminderDialog open={!!emailing} license={emailing} onClose={() => setEmailing(null)} />
    </>
  );
}
