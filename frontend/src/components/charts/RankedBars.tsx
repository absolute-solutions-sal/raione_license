import { motion, useReducedMotion } from 'motion/react';
import { BarChart3 } from 'lucide-react';
import { money } from '../../lib/format';
import type { RankedItem } from '../../lib/licenses';
import { EmptyState } from '../ui';

/**
 * Ranked horizontal bars for one series: largest first, one hue, value at the
 * end of the row. Thin bars, square at the baseline, 4px rounded data-end.
 * Name and value share a line; the bar runs the full width beneath them so
 * bars stay comparable even in a narrow card.
 */
export function RankedBars({ items, color, currency, unit = '/mo', empty }: { items: RankedItem[]; color: string; currency: string; unit?: string; empty: string }) {
  const reduce = useReducedMotion();
  if (!items.length) return <EmptyState icon={BarChart3} title="Nothing to show yet">{empty}</EmptyState>;
  const max = Math.max(...items.map((i) => i.value));

  return (
    <ul className="space-y-0.5 px-3 pb-4 pt-3">
      {items.map((item, idx) => {
        const pct = Math.max(1, (item.value / max) * 100);
        return (
          <li key={item.label} className="group rounded-lg px-2 py-2 transition-colors hover:bg-white/[0.035]">
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate text-sm text-fg-muted group-hover:text-fg" title={item.label}>
                {item.label}
                <span className="ml-1.5 text-[11px] text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100">
                  {item.count} license{item.count === 1 ? '' : 's'}
                </span>
              </span>
              <span className="tabular shrink-0 text-sm font-medium text-fg">
                {money(item.value, currency)}
                <span className="text-[11px] font-normal text-fg-subtle">{unit}</span>
              </span>
            </div>
            <div className="relative mt-1.5 h-2" aria-hidden>
              <motion.div
                className="absolute inset-y-0 left-0 rounded-r-[4px]"
                style={{ background: color, width: `${pct}%`, transformOrigin: 'left' }}
                initial={reduce ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.8, delay: reduce ? 0 : 0.1 + idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
