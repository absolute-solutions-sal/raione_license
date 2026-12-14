import type { BillingCycle, Direction, License } from './types';

/* ---------- dates (all local, date-only) ---------- */

export function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/** Whole days from `from` to `to` (DST-safe). */
export function dayDiff(to: Date, from: Date): number {
  const a = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  const b = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.round((a - b) / 86_400_000);
}

function addMonthsClamped(base: Date, months: number, day: number): Date {
  const y = base.getFullYear() + Math.floor((base.getMonth() + months) / 12);
  const m = (((base.getMonth() + months) % 12) + 12) % 12;
  return new Date(y, m, Math.min(day, daysInMonth(y, m)));
}

/* ---------- money ---------- */

const CYCLE_MONTHS: Record<BillingCycle, number | null> = { monthly: 1, quarterly: 3, annual: 12, one_time: null };

/** The license's cost or income spread per month (annual ÷ 12, quarterly ÷ 3). One-time = 0. */
export function monthlyValue(l: License): number {
  if (l.status !== 'active' || l.amount === null || !l.billingCycle) return 0;
  const months = CYCLE_MONTHS[l.billingCycle];
  return months ? l.amount / months : 0;
}

/** The currency most licenses use: totals and charts are shown in it. */
export function primaryCurrency(list: License[]): string {
  const counts = new Map<string, number>();
  for (const l of list) if (l.amount !== null) counts.set(l.currency, (counts.get(l.currency) ?? 0) + 1);
  let best = 'USD';
  let max = 0;
  for (const [c, n] of counts) if (n > max) [best, max] = [c, n];
  return best;
}

/* ---------- renewals ---------- */

export interface Renewal {
  date: Date;
  days: number;
  overdue: boolean;
}

/**
 * Next renewal for an active license: its stored renewal date, which "Renew"
 * moves forward one cycle. Once the date passes it is overdue until renewed.
 * A monthly license with only a renewal day uses the next occurrence of it.
 * Mirrors dueDateOf() in the API.
 */
export function nextRenewal(l: License, ref = startOfToday()): Renewal | null {
  if (l.status !== 'active') return null;
  if (l.renewalDate) {
    const date = parseIsoDate(l.renewalDate);
    const days = dayDiff(date, ref);
    return { date, days, overdue: days < 0 };
  }
  if (l.billingCycle === 'monthly' && l.renewalDay) {
    let date = addMonthsClamped(ref, 0, l.renewalDay);
    if (date < ref) date = addMonthsClamped(ref, 1, l.renewalDay);
    return { date, days: dayDiff(date, ref), overdue: false };
  }
  return null;
}

/** The due date one billing cycle after `due` (what "Renew" moves it to by default). Mirrors nextCycleDate() in the API. */
export function nextCycleDate(l: License, due: Date): Date | null {
  const months = l.billingCycle ? CYCLE_MONTHS[l.billingCycle] : null;
  if (!months) return null;
  const anchor = l.billingCycle === 'monthly' && l.renewalDay ? l.renewalDay : due.getDate();
  return addMonthsClamped(due, months, anchor);
}

export type Urgency = 'overdue' | 'week' | 'month' | 'later';
export function urgencyOf(r: Renewal): Urgency {
  if (r.overdue) return 'overdue';
  if (r.days <= 7) return 'week';
  if (r.days <= 30) return 'month';
  return 'later';
}

/** Whether a renewal can be recorded: it has a due date, or a recurring cycle to give it one. */
export function canRenew(l: License): boolean {
  return l.status === 'active' && (!!nextRenewal(l) || (!!l.billingCycle && l.billingCycle !== 'one_time'));
}

/** The best phone / e-mail for a license: its client's contact details, else the number typed on the license. */
export function contactDetails(l: License): { phone: string | null; email: string | null; person: string | null } {
  return {
    phone: l.contact?.phone ?? l.contactNumber ?? null,
    email: l.contact?.email ?? null,
    person: l.contact?.contactPerson ?? null,
  };
}

/* ---------- attention flags ---------- */

export type Flag = 'overdue' | 'pending' | 'trial' | 'no_amount' | 'no_schedule' | 'no_contact';

export const FLAG_INFO: Record<Flag, { label: string; hint: string }> = {
  overdue: { label: 'Renewal overdue', hint: 'Renewal date has passed: renew it or update the date' },
  pending: { label: 'Amount pending', hint: 'Price still needs to be confirmed' },
  trial: { label: 'On trial', hint: 'Trial: decide on pricing and a billing cycle' },
  no_amount: { label: 'No amount', hint: 'Marked confirmed but no amount entered' },
  no_schedule: { label: 'No renewal schedule', hint: 'Add a renewal day or date' },
  no_contact: { label: 'No contact details', hint: 'Client has no phone number or e-mail' },
};

export function attentionFlags(l: License, ref = startOfToday()): Flag[] {
  if (l.status !== 'active') return [];
  const flags: Flag[] = [];
  const renewal = nextRenewal(l, ref);
  if (renewal?.overdue) flags.push('overdue');
  if (l.pricingStatus === 'pending') flags.push('pending');
  if (l.pricingStatus === 'trial') flags.push('trial');
  if (l.pricingStatus === 'confirmed' && l.amount === null) flags.push('no_amount');
  if (!renewal && l.billingCycle !== 'one_time') flags.push('no_schedule');
  if (l.direction === 'incoming') {
    const c = contactDetails(l);
    if (!c.phone && !c.email) flags.push('no_contact');
  }
  return flags;
}

/* ---------- aggregates ---------- */

export interface Summary {
  currency: string;
  incomingMonthly: number;
  outgoingMonthly: number;
  net: number;
  activeIncoming: number;
  activeOutgoing: number;
  upcoming30: { count: number; incoming: number; outgoing: number };
  attention: number;
  otherCurrencies: string[];
}

export function summarize(list: License[], ref = startOfToday()): Summary {
  const currency = primaryCurrency(list);
  const s: Summary = {
    currency,
    incomingMonthly: 0,
    outgoingMonthly: 0,
    net: 0,
    activeIncoming: 0,
    activeOutgoing: 0,
    upcoming30: { count: 0, incoming: 0, outgoing: 0 },
    attention: 0,
    otherCurrencies: [],
  };
  const others = new Set<string>();
  for (const l of list) {
    if (l.status !== 'active') continue;
    if (l.direction === 'incoming') s.activeIncoming++;
    else s.activeOutgoing++;
    if (attentionFlags(l, ref).length) s.attention++;
    if (l.amount !== null && l.currency !== currency) {
      others.add(l.currency);
      continue;
    }
    const mv = monthlyValue(l);
    if (l.direction === 'incoming') s.incomingMonthly += mv;
    else s.outgoingMonthly += mv;
    const r = nextRenewal(l, ref);
    if (r && !r.overdue && r.days <= 30) {
      s.upcoming30.count++;
      if (l.direction === 'incoming') s.upcoming30.incoming += l.amount ?? 0;
      else s.upcoming30.outgoing += l.amount ?? 0;
    }
  }
  s.net = s.incomingMonthly - s.outgoingMonthly;
  s.otherCurrencies = [...others];
  return s;
}

export interface RankedItem {
  label: string;
  value: number;
  count: number;
}

/** Monthly-equivalent totals grouped by a key, largest first; the tail past `max` folds into "Other". */
export function rankBy(list: License[], direction: Direction, key: (l: License) => string, currency: string, max = 7): RankedItem[] {
  const groups = new Map<string, RankedItem>();
  for (const l of list) {
    if (l.direction !== direction || l.currency !== currency) continue;
    const v = monthlyValue(l);
    if (v <= 0) continue;
    const k = key(l);
    const g = groups.get(k) ?? { label: k, value: 0, count: 0 };
    g.value += v;
    g.count++;
    groups.set(k, g);
  }
  const sorted = [...groups.values()].sort((a, b) => b.value - a.value);
  if (sorted.length <= max) return sorted;
  const head = sorted.slice(0, max - 1);
  const tail = sorted.slice(max - 1);
  head.push({
    label: `Other (${tail.length})`,
    value: tail.reduce((s, x) => s + x.value, 0),
    count: tail.reduce((s, x) => s + x.count, 0),
  });
  return head;
}

export interface MonthBucket {
  key: string;
  date: Date;
  incoming: number;
  outgoing: number;
}

/** Projected payments per calendar month for the next `months` months, from billing cycles and dates. */
export function projectPayments(list: License[], currency: string, months = 12, ref = startOfToday()): MonthBucket[] {
  const start = new Date(ref.getFullYear(), ref.getMonth(), 1);
  const buckets: MonthBucket[] = Array.from({ length: months }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth() + i, 1);
    return { key: toIsoDate(date).slice(0, 7), date, incoming: 0, outgoing: 0 };
  });
  const index = new Map(buckets.map((b, i) => [b.key, i]));
  const add = (d: Date, l: License) => {
    const i = index.get(toIsoDate(d).slice(0, 7));
    if (i !== undefined) buckets[i]![l.direction] += l.amount ?? 0;
  };

  for (const l of list) {
    if (l.status !== 'active' || !l.amount || !l.billingCycle || l.currency !== currency) continue;
    if (l.billingCycle === 'monthly') {
      for (const b of buckets) b[l.direction] += l.amount;
      continue;
    }
    if (!l.renewalDate) continue;
    const anchor = parseIsoDate(l.renewalDate);
    if (l.billingCycle === 'one_time') {
      add(anchor, l);
      continue;
    }
    const step = CYCLE_MONTHS[l.billingCycle]!;
    for (let k = 0; k < 600; k++) {
      const d = addMonthsClamped(anchor, k * step, anchor.getDate());
      if (d >= new Date(start.getFullYear(), start.getMonth() + months, 1)) break;
      if (d >= start) add(d, l);
    }
  }
  return buckets;
}
