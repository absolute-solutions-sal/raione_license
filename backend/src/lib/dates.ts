/**
 * Date-only arithmetic on 'YYYY-MM-DD' strings, done in UTC so daylight-saving
 * changes can never shift a day. "Today" is always taken in a named time zone.
 */

export type Cycle = 'monthly' | 'quarterly' | 'annual' | 'one_time';
export const CYCLE_MONTHS: Partial<Record<Cycle, number>> = { monthly: 1, quarterly: 3, annual: 12 };

function parts(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return [y, m - 1, d];
}

const pad = (n: number) => String(n).padStart(2, '0');
const fmt = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Today's date in `timeZone`, as YYYY-MM-DD. */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** The current hour (0–23) in `timeZone`. */
export function hourIn(timeZone: string, now = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now));
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = parts(from);
  const [y2, m2, d2] = parts(to);
  return Math.round((Date.UTC(y2, m2, d2) - Date.UTC(y1, m1, d1)) / 86_400_000);
}

/**
 * `iso` moved by `months`, on `anchorDay` (default: its own day) clamped to the
 * month's length, so a renewal on the 31st lands on 28 Feb and back on 31 Mar.
 */
export function addMonths(iso: string, months: number, anchorDay?: number): string {
  const [y, m, d] = parts(iso);
  const total = m + months;
  const ny = y + Math.floor(total / 12);
  const nm = ((total % 12) + 12) % 12;
  return fmt(ny, nm, Math.min(anchorDay ?? d, daysInMonth(ny, nm)));
}

/** The first date on or after `today` that falls on day-of-month `day` (clamped). */
export function nextOccurrence(day: number, today: string): string {
  const [y, m] = parts(today);
  const candidate = fmt(y, m, Math.min(day, daysInMonth(y, m)));
  return candidate >= today ? candidate : addMonths(candidate, 1, day);
}

export interface Schedulable {
  status: string;
  billingCycle: Cycle | null;
  renewalDate: string | null;
  renewalDay: number | null;
}

/** When an active license is next due: its stored renewal date, or for a monthly one without a date, the next renewal day. */
export function dueDateOf(l: Schedulable, today: string): string | null {
  if (l.status !== 'active') return null;
  if (l.renewalDate) return l.renewalDate;
  if (l.billingCycle === 'monthly' && l.renewalDay) return nextOccurrence(l.renewalDay, today);
  return null;
}

/** The due date one billing cycle after `due`, or null for one-time / unscheduled licenses. */
export function nextCycleDate(l: Schedulable, due: string): string | null {
  const months = l.billingCycle ? CYCLE_MONTHS[l.billingCycle] : undefined;
  if (!months) return null;
  const anchor = l.billingCycle === 'monthly' && l.renewalDay ? l.renewalDay : Number(due.slice(8, 10));
  return addMonths(due, months, anchor);
}

const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** 4 January 2027 */
export function formatLongDate(iso: string): string {
  const [y, m, d] = parts(iso);
  return longDate.format(new Date(Date.UTC(y, m, d)));
}
