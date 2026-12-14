const moneyCache = new Map<string, Intl.NumberFormat>();

export function money(value: number, currency = 'USD', opts: { compact?: boolean; cents?: boolean } = {}): string {
  const key = `${currency}|${opts.compact ? 1 : 0}|${String(opts.cents)}`;
  let fmt = moneyCache.get(key);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
        notation: opts.compact ? 'compact' : 'standard',
        minimumFractionDigits: opts.cents === false ? 0 : undefined,
        maximumFractionDigits: opts.cents === false ? 0 : 2,
      });
    } catch {
      fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
    }
    moneyCache.set(key, fmt);
  }
  return fmt.format(value);
}

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const shortDateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'short' });
const monthYearFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export const fmtDate = (d: Date) => dateFmt.format(d);
export const fmtShortDate = (d: Date) => shortDateFmt.format(d);
export const fmtMonth = (d: Date) => monthFmt.format(d);
export const fmtMonthYear = (d: Date) => monthYearFmt.format(d);
export const fmtDateTime = (iso: string) => dateTimeFmt.format(new Date(iso));

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export function fmtRelative(iso: string): string {
  const diffSec = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diffSec);
  if (abs < 60) return rtf.format(Math.round(diffSec), 'second');
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSec / 86400), 'day');
  return fmtDateTime(iso);
}

export function inDays(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  if (days < 0) return `${-days} days overdue`;
  return `in ${days} days`;
}
