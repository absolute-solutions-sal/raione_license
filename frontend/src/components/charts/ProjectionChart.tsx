import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChartColumn, Table2 } from 'lucide-react';
import { fmtMonth, fmtMonthYear, money } from '../../lib/format';
import type { MonthBucket } from '../../lib/licenses';
import { DIRECTION_LABEL, type Direction } from '../../lib/types';
import { SERIES_COLOR, cx } from '../ui';

const PLOT_H = 250;
const TIP_W = 176;
const AXIS_H = 28;
const TOP_PAD = 22; // room for the peak labels
const LEFT = 52;
const SERIES: Direction[] = ['incoming', 'outgoing'];

function niceStep(max: number, count = 4): number {
  const raw = max / count;
  if (raw <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(raw));
  const f = raw / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
}

/** Column path: square at the baseline, 4px rounded data-end. */
function columnPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

export function ProjectionChart({ buckets, currency }: { buckets: MonthBucket[]; currency: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const reduce = useReducedMotion();

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width - 16);
    const ro = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [table]);

  const max = Math.max(1, ...buckets.flatMap((b) => [b.incoming, b.outgoing]));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  const plotW = Math.max(0, width - LEFT - 8);
  const band = plotW / buckets.length;
  const barW = Math.max(4, Math.min(24, (band * 0.62 - 2) / 2));
  const y = (v: number) => TOP_PAD + PLOT_H - (v / top) * PLOT_H;
  const fmtTick = (v: number) => money(v, currency, { compact: v >= 10_000, cents: false });

  // Direct-label each series' peak (skip the second if it shares a month with the first).
  const peaks = useMemo(() => {
    const out: { i: number; s: Direction }[] = [];
    for (const s of SERIES) {
      let best = -1;
      buckets.forEach((b, i) => {
        if (b[s] > 0 && (best < 0 || b[s] > buckets[best]![s])) best = i;
      });
      if (best >= 0 && !out.some((p) => p.i === best)) out.push({ i: best, s });
    }
    return out;
  }, [buckets]);

  const hovered = hover !== null ? buckets[hover] : null;
  // Tooltip sits beside the hovered month (right of it in the first half, left in the second), never over the axis.
  const tooltipLeft =
    hover === null ? 0 : hover < buckets.length / 2 ? LEFT + band * (hover + 1) + 8 : Math.max(LEFT, LEFT + band * hover - TIP_W - 8);
  const totals = buckets.reduce((t, b) => ({ incoming: t.incoming + b.incoming, outgoing: t.outgoing + b.outgoing }), { incoming: 0, outgoing: 0 });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
        <div className="flex items-center gap-4" aria-hidden={table}>
          {SERIES.map((s) => (
            <span key={s} className="flex items-center gap-2 text-xs text-fg-muted">
              <span className="size-2.5 rounded-[3px]" style={{ background: SERIES_COLOR[s] }} />
              {DIRECTION_LABEL[s]}
            </span>
          ))}
        </div>
        <button
          onClick={() => setTable((t) => !t)}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-fg-muted transition-colors hover:bg-white/5 hover:text-fg"
          aria-pressed={table}
        >
          {table ? <ChartColumn className="size-3.5" /> : <Table2 className="size-3.5" />}
          {table ? 'Chart view' : 'Table view'}
        </button>
      </div>

      {table ? (
        <div className="overflow-x-auto px-5 pb-5 pt-3">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-fg-subtle">
                <th className="py-2 font-medium">Month</th>
                <th className="py-2 text-right font-medium">{DIRECTION_LABEL.incoming}</th>
                <th className="py-2 text-right font-medium">{DIRECTION_LABEL.outgoing}</th>
                <th className="py-2 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {buckets.map((b) => (
                <tr key={b.key} className="border-b border-line/60 last:border-0">
                  <td className="py-2 text-fg">{fmtMonthYear(b.date)}</td>
                  <td className="py-2 text-right text-fg-muted">{money(b.incoming, currency)}</td>
                  <td className="py-2 text-right text-fg-muted">{money(b.outgoing, currency)}</td>
                  <td className="py-2 text-right font-medium text-fg">{money(b.incoming - b.outgoing, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={wrap} className="relative w-full min-w-0 overflow-hidden px-2 pb-3 pt-2" onPointerLeave={() => setHover(null)}>
          {width > 0 && (
          <svg width={width} height={TOP_PAD + PLOT_H + AXIS_H} role="img" aria-label="Projected payments per month, next 12 months" className="block overflow-visible">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={LEFT} x2={width - 8} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--color-line-strong)' : 'var(--color-line)'} strokeWidth={1} shapeRendering="crispEdges" />
                <text x={LEFT - 10} y={y(t)} dy="0.32em" textAnchor="end" className="tabular fill-fg-subtle text-[11px]">
                  {fmtTick(t)}
                </text>
              </g>
            ))}

            {buckets.map((b, i) => {
              const cx0 = LEFT + band * i + band / 2;
              const groupW = barW * 2 + 2;
              const dim = hover !== null && hover !== i;
              return (
                <g key={b.key}>
                  {hover === i && <rect x={LEFT + band * i + 2} y={TOP_PAD} width={band - 4} height={PLOT_H} rx={6} fill="rgb(255 255 255 / 0.035)" />}
                  {SERIES.map((s, si) => {
                    const v = b[s];
                    if (v <= 0) return null;
                    const x = cx0 - groupW / 2 + si * (barW + 2);
                    const h = Math.max(1, (v / top) * PLOT_H);
                    return (
                      <motion.path
                        key={s}
                        d={columnPath(x, y(v), barW, h)}
                        fill={SERIES_COLOR[s]}
                        initial={reduce ? false : { scaleY: 0 }}
                        animate={{ scaleY: 1, opacity: dim ? 0.35 : 1 }}
                        transition={{ duration: 0.7, delay: reduce ? 0 : 0.05 + i * 0.035, ease: [0.22, 1, 0.36, 1] }}
                        style={{ transformOrigin: 'bottom', transformBox: 'fill-box' }}
                      />
                    );
                  })}
                  {peaks
                    .filter((p) => p.i === i)
                    .map((p) => {
                      const si = SERIES.indexOf(p.s);
                      const x = cx0 - groupW / 2 + si * (barW + 2) + barW / 2;
                      return (
                        <text key={p.s} x={x} y={y(b[p.s]) - 7} textAnchor="middle" className="tabular fill-fg text-[11px] font-medium">
                          {money(b[p.s], currency, { cents: false })}
                        </text>
                      );
                    })}
                  {/* On narrow charts label every other month so names never collide */}
                  {(band >= 34 || i % 2 === 0 || hover === i) && (
                    <text x={cx0} y={TOP_PAD + PLOT_H + 18} textAnchor="middle" className={cx('text-[11px]', hover === i ? 'fill-fg' : 'fill-fg-subtle')}>
                      {fmtMonth(b.date)}
                    </text>
                  )}
                  {/* Hit target: the whole month band, bigger than the marks */}
                  <rect
                    x={LEFT + band * i}
                    y={TOP_PAD}
                    width={band}
                    height={PLOT_H + AXIS_H}
                    fill="transparent"
                    tabIndex={0}
                    role="img"
                    aria-label={`${fmtMonthYear(b.date)}: ${DIRECTION_LABEL.incoming} ${money(b.incoming, currency)}, ${DIRECTION_LABEL.outgoing} ${money(b.outgoing, currency)}`}
                    onPointerEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    className="cursor-default outline-none"
                  />
                </g>
              );
            })}
          </svg>
          )}

          <AnimatePresence>
            {hovered && (
              <motion.div
                key="tip"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0, left: tooltipLeft }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="glass-strong pointer-events-none absolute top-6 z-10 rounded-xl px-3 py-2.5 shadow-xl"
                style={{ width: TIP_W }}
              >
                <p className="mb-1.5 text-xs text-fg-muted">{fmtMonthYear(hovered.date)}</p>
                {SERIES.map((s) => (
                  <div key={s} className="flex items-center gap-2 py-0.5">
                    <span className="h-0.5 w-3 rounded-full" style={{ background: SERIES_COLOR[s] }} />
                    <span className="tabular text-sm font-semibold text-fg">{money(hovered[s], currency)}</span>
                    <span className="ml-auto text-[11px] text-fg-subtle">{DIRECTION_LABEL[s]}</span>
                  </div>
                ))}
                <div className="mt-1.5 flex items-center justify-between border-t border-white/10 pt-1.5 text-xs">
                  <span className="text-fg-subtle">Net</span>
                  <span className="tabular font-semibold text-fg">{money(hovered.incoming - hovered.outgoing, currency)}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <dl className="grid grid-cols-3 gap-2 border-t border-white/[0.06] px-5 py-4">
        {([
          [`${DIRECTION_LABEL.incoming}, 12 mo`, totals.incoming],
          [`${DIRECTION_LABEL.outgoing}, 12 mo`, totals.outgoing],
          ['Net, 12 mo', totals.incoming - totals.outgoing],
        ] as const).map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="truncate text-xs text-fg-subtle">{label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tracking-tight text-fg">{money(value, currency)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
