import { useCallback, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarCheck, CircleCheck, TriangleAlert } from 'lucide-react';
import { useLicenses } from '../lib/queries';
import { fmtDate, fmtMonth, money } from '../lib/format';
import {
  FLAG_INFO,
  attentionFlags,
  nextRenewal,
  projectPayments,
  rankBy,
  startOfToday,
  summarize,
  type Flag,
} from '../lib/licenses';
import { CYCLE_LABEL } from '../lib/types';
import { ProjectionChart } from '../components/charts/ProjectionChart';
import { RankedBars } from '../components/charts/RankedBars';
import { AnimatedNumber, Card, CardHeader, DirectionTag, EmptyState, PageHeader, SERIES_COLOR, UrgencyBadge } from '../components/ui';
import { LoadError, PageSkeleton } from './shared';

export function OverviewPage() {
  const { data: licenses, isPending, error, refetch } = useLicenses();
  const today = startOfToday();

  const model = useMemo(() => {
    if (!licenses) return null;
    const s = summarize(licenses, today);
    const upcoming = licenses
      .map((l) => ({ l, r: nextRenewal(l, today) }))
      .filter((x): x is { l: typeof x.l; r: NonNullable<typeof x.r> } => !!x.r && !x.r.overdue && x.r.days <= 30)
      .sort((a, b) => a.r.days - b.r.days);
    const flagGroups = new Map<Flag, string[]>();
    for (const l of licenses) for (const f of attentionFlags(l, today)) flagGroups.set(f, [...(flagGroups.get(f) ?? []), l.name]);
    return {
      s,
      upcoming,
      flagGroups: [...flagGroups.entries()],
      projection: projectPayments(licenses, s.currency, 12, today),
      byClient: rankBy(licenses, 'incoming', (l) => l.name, s.currency),
      byProduct: rankBy(licenses, 'outgoing', (l) => l.product, s.currency),
    };
  }, [licenses]);

  const cur = model?.s.currency ?? 'USD';
  const fmtMoney = useCallback((n: number) => money(n, cur), [cur]);
  const fmtSigned = useCallback((n: number) => (n > 0.004 ? '+' : n < -0.004 ? '−' : '') + money(Math.abs(n), cur), [cur]);
  const fmtCount = useCallback((n: number) => String(Math.round(n)), []);

  if (isPending) return <PageSkeleton />;
  if (error || !model) return <LoadError error={error} onRetry={() => void refetch()} />;
  const { s } = model;

  return (
    <>
      <PageHeader title="Overview" subtitle={`Recurring money in and out · ${fmtDate(today)}`} />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Hero figure: the one number this dashboard leads with */}
        <Card className="relative overflow-hidden p-6 md:col-span-2" delay={0}>
          <div className="pointer-events-none absolute -right-20 -top-28 size-72 rounded-full bg-gradient-to-br from-brand-blue/25 to-brand-violet/25 blur-3xl" />
          <p className="relative text-sm font-medium text-fg-muted">Net monthly recurring</p>
          <AnimatedNumber value={s.net} format={fmtSigned} className="relative mt-2 block text-5xl font-semibold tracking-tight text-fg sm:text-6xl" />
          <p className="relative mt-3 text-sm text-fg-muted">
            {money(s.incomingMonthly, cur)} coming in − {money(s.outgoingMonthly, cur)} going out, per month.
            <span className="text-fg-subtle"> Annual items are spread over 12 months.</span>
          </p>
          {s.otherCurrencies.length > 0 && (
            <p className="relative mt-2 text-xs text-fg-subtle">Totals in {cur}; items in {s.otherCurrencies.join(', ')} are not included.</p>
          )}
        </Card>

        <StatTile
          delay={0.06}
          label="We get paid / month"
          icon={<ArrowDownLeft className="size-4" style={{ color: SERIES_COLOR.incoming }} />}
          value={<AnimatedNumber value={s.incomingMonthly} format={fmtMoney} />}
          caption={`${s.activeIncoming} active client license${s.activeIncoming === 1 ? '' : 's'}`}
        />
        <StatTile
          delay={0.12}
          label="We pay / month"
          icon={<ArrowUpRight className="size-4" style={{ color: SERIES_COLOR.outgoing }} />}
          value={<AnimatedNumber value={s.outgoingMonthly} format={fmtMoney} />}
          caption={`${s.activeOutgoing} active subscription${s.activeOutgoing === 1 ? '' : 's'}`}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" delay={0.16}>
          <CardHeader title="Projected payments, next 12 months" subtitle="From billing cycles and renewal dates of active licenses" />
          <ProjectionChart buckets={model.projection} currency={cur} />
        </Card>

        <Card delay={0.22} className="flex flex-col">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                Renewals in the next 30 days
                <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-xs font-medium text-fg-muted">
                  <AnimatedNumber value={model.upcoming.length} format={fmtCount} />
                </span>
              </span>
            }
            subtitle={`${money(s.upcoming30.incoming, cur)} due to us · ${money(s.upcoming30.outgoing, cur)} we pay`}
          />
          {model.upcoming.length === 0 ? (
            <EmptyState icon={CalendarCheck} title="Nothing renews in the next 30 days" />
          ) : (
            <ul className="mt-3 flex-1 space-y-1 px-3">
              {model.upcoming.slice(0, 7).map(({ l, r }, i) => (
                <motion.li
                  key={l.id}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.3 + i * 0.05 }}
                  className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-white/[0.035]"
                >
                  <div className="grid w-11 shrink-0 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.03] py-1 text-center">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-fg-subtle">{fmtMonth(r.date)}</span>
                    <span className="tabular -mt-0.5 text-base font-semibold text-fg">{r.date.getDate()}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-fg">{l.name}</p>
                    <p className="flex items-center gap-1.5 truncate text-xs text-fg-subtle">
                      <DirectionTag direction={l.direction} short /> {l.product}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="tabular text-sm font-medium text-fg">{l.amount !== null ? money(l.amount, l.currency) : '—'}</p>
                    <UrgencyBadge renewal={r} />
                  </div>
                </motion.li>
              ))}
            </ul>
          )}
          <Link to="/renewals" className="m-3 mt-2 flex items-center justify-center gap-1.5 rounded-xl py-2 text-sm text-fg-muted transition-colors hover:bg-white/[0.04] hover:text-fg">
            All renewals <ArrowRight className="size-4" />
          </Link>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card delay={0.26}>
          <CardHeader title="Income by client" subtitle={`Monthly equivalent, ${cur}`} />
          <RankedBars items={model.byClient} color={SERIES_COLOR.incoming} currency={cur} empty="Add an amount to client licenses to see them here." />
        </Card>
        <Card delay={0.3}>
          <CardHeader title="Spend by license" subtitle={`Monthly equivalent, ${cur}`} />
          <RankedBars items={model.byProduct} color={SERIES_COLOR.outgoing} currency={cur} empty="Add an amount to subscriptions to see them here." />
        </Card>
        <Card delay={0.34} className="lg:col-span-2 xl:col-span-1">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                Needs attention
                <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-xs font-medium text-fg-muted">{s.attention}</span>
              </span>
            }
            subtitle="Licenses with missing or unconfirmed details"
          />
          {model.flagGroups.length === 0 ? (
            <EmptyState icon={CircleCheck} title="All licenses are complete" />
          ) : (
            <ul className="space-y-1 px-3 pb-4 pt-3">
              {model.flagGroups.map(([flag, names]) => (
                <li key={flag}>
                  <Link
                    to={`/licenses?flag=${flag}`}
                    className="group flex items-start gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-white/[0.035]"
                  >
                    <TriangleAlert
                      className="mt-0.5 size-4 shrink-0"
                      style={{ color: flag === 'overdue' ? 'var(--color-critical)' : flag === 'no_contact' ? 'var(--color-fg-subtle)' : 'var(--color-warning)' }}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center justify-between gap-2 text-sm font-medium text-fg">
                        {FLAG_INFO[flag].label}
                        <span className="tabular text-xs text-fg-muted">{names.length}</span>
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-fg-subtle">{names.join(', ')}</p>
                    </div>
                    <ArrowRight className="mt-0.5 size-4 shrink-0 text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <p className="mt-6 text-xs text-fg-subtle">
        Monthly figures count active licenses with an amount: {CYCLE_LABEL.annual.toLowerCase()} ÷ 12, {CYCLE_LABEL.quarterly.toLowerCase()} ÷ 3.
        Trials and pending amounts are excluded until confirmed.
      </p>
    </>
  );
}

function StatTile({ label, value, caption, icon, delay }: { label: string; value: ReactNode; caption: string; icon: ReactNode; delay: number }) {
  return (
    <Card className="flex flex-col justify-between p-5" delay={delay}>
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-fg-muted">{label}</p>
        <span className="grid size-8 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.03]">{icon}</span>
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight text-fg">{value}</p>
      <p className="mt-1 text-xs text-fg-subtle">{caption}</p>
    </Card>
  );
}
