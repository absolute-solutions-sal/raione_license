import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { animate, motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  CircleCheck,
  CircleHelp,
  CirclePause,
  CircleX,
  Clock,
  LoaderCircle,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { inDays } from '../lib/format';
import { urgencyOf, type Renewal } from '../lib/licenses';
import { DIRECTION_LABEL, PRICING_LABEL, STATUS_LABEL, type Direction, type LicenseStatus, type PricingStatus } from '../lib/types';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export const SERIES_COLOR: Record<Direction, string> = {
  incoming: 'var(--color-incoming)',
  outgoing: 'var(--color-outgoing)',
};

/* ---------- layout ---------- */

export function Card({ className, children, delay = 0, ...rest }: HTMLMotionProps<'div'> & { delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
      className={cx('glass min-w-0 rounded-2xl', className)}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 pt-5">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-fg-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-fg-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ---------- numbers ---------- */

/** Counts up to `value` on first render and tweens between later values. */
export function AnimatedNumber({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = format(value);
      prev.current = value;
      return;
    }
    const controls = animate(prev.current, value, {
      duration: 1.1,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        el.textContent = format(v);
      },
    });
    prev.current = value;
    return () => controls.stop();
  }, [value, format, reduce]);
  return (
    <span ref={ref} className={className}>
      {format(reduce ? value : prev.current)}
    </span>
  );
}

/* ---------- badges ---------- */

function Pill({ icon: Icon, color, children, title }: { icon: LucideIcon; color: string; children: ReactNode; title?: string }) {
  return (
    <span
      title={title}
      style={{ '--c': color } as CSSProperties}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[color-mix(in_oklab,var(--c)_35%,transparent)] bg-[color-mix(in_oklab,var(--c)_12%,transparent)] px-2 py-0.5 text-xs font-medium text-fg"
    >
      <Icon className="size-3.5 shrink-0 text-[var(--c)]" aria-hidden />
      {children}
    </span>
  );
}

export function UrgencyBadge({ renewal }: { renewal: Renewal }) {
  const u = urgencyOf(renewal);
  const label = inDays(renewal.days);
  if (u === 'overdue') return <Pill icon={TriangleAlert} color="var(--color-critical)">{label}</Pill>;
  if (u === 'week') return <Pill icon={Clock} color="var(--color-serious)">{label}</Pill>;
  if (u === 'month') return <Pill icon={CalendarClock} color="var(--color-warning)">{label}</Pill>;
  return <Pill icon={CalendarDays} color="var(--color-fg-subtle)">{label}</Pill>;
}

export function PricingBadge({ status }: { status: PricingStatus }) {
  if (status === 'confirmed') return <Pill icon={CircleCheck} color="var(--color-good)">{PRICING_LABEL.confirmed}</Pill>;
  if (status === 'pending') return <Pill icon={CircleHelp} color="var(--color-warning)">{PRICING_LABEL.pending}</Pill>;
  return <Pill icon={Sparkles} color="var(--color-fg-muted)">{PRICING_LABEL.trial}</Pill>;
}

export function LifecycleBadge({ status }: { status: LicenseStatus }) {
  if (status === 'active') return null;
  if (status === 'paused') return <Pill icon={CirclePause} color="var(--color-fg-muted)">{STATUS_LABEL.paused}</Pill>;
  return <Pill icon={CircleX} color="var(--color-fg-subtle)">{STATUS_LABEL.cancelled}</Pill>;
}

export function DirectionTag({ direction, short }: { direction: Direction; short?: boolean }) {
  const Icon = direction === 'incoming' ? ArrowDownLeft : ArrowUpRight;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-fg-muted">
      <span
        className="grid size-5 place-items-center rounded-md"
        style={{ background: `color-mix(in oklab, ${SERIES_COLOR[direction]} 18%, transparent)` }}
      >
        <Icon className="size-3.5" style={{ color: SERIES_COLOR[direction] }} aria-hidden />
      </span>
      {!short && DIRECTION_LABEL[direction]}
    </span>
  );
}

/* ---------- feedback ---------- */

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cx('animate-spin', className ?? 'size-4')} aria-hidden />;
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 grid size-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.04]">
        <Icon className="size-5 text-fg-muted" aria-hidden />
      </div>
      <p className="font-medium text-fg">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-fg-muted">{children}</div>}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0, x: 0 }}
      animate={{ opacity: 1, x: [0, -6, 6, -4, 4, 0] }}
      transition={{ duration: 0.4 }}
      className="flex items-start gap-2 rounded-xl border border-[color-mix(in_oklab,var(--color-critical)_40%,transparent)] bg-[color-mix(in_oklab,var(--color-critical)_12%,transparent)] px-3 py-2.5 text-sm text-fg"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-critical" aria-hidden />
      <span>{children}</span>
    </motion.div>
  );
}

export function Field({
  label,
  error,
  hint,
  children,
  className,
  htmlFor,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={className}>
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-xs text-[color-mix(in_oklab,var(--color-critical)_70%,white)]">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-fg-subtle">{hint}</p>
      ) : null}
    </div>
  );
}
