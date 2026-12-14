/**
 * Automatic renewal reminders.
 *
 * Once a day, at the hour set in Settings (in the chosen time zone), every
 * active license that has reached a reminder "stage" goes into one summary
 * e-mail. Stages are the configured days-before (e.g. 30, 7, 1), the due day,
 * and "overdue", repeated every N days. A stage is recorded in reminder_marks
 * once it has been mailed, so each one is sent exactly once, and a stage missed
 * while the server was down is caught up the next day.
 */
import { pool, type Queryable } from '../db.js';
import { config } from '../config.js';
import { daysBetween, dueDateOf, hourIn, todayIn, type Cycle } from '../lib/dates.js';
import type { ReminderSettings } from '../lib/schemas.js';
import { describeMailError, logEmail, mailEnabled, sendMail } from '../mail/mailer.js';
import { renderDigest, type MailItem, type MailLicense } from '../mail/templates.js';
import { getReminderSettings, getReminderState, setReminderState } from './settings.js';

const LOCK_ID = 727274002;
const RETRY_MS = 60 * 60 * 1000;

/** The reminder stage a license is in `days` before (negative: after) its due date, or null if none yet. */
export function stageFor(days: number, cycle: Cycle | null, s: Pick<ReminderSettings, 'daysBefore' | 'onDueDay' | 'overdueEveryDays'>): string | null {
  if (days < 0) {
    if (!s.overdueEveryDays) return 'overdue';
    return `overdue-${Math.floor((-days - 1) / s.overdueEveryDays)}`;
  }
  let stages = [...s.daysBefore];
  if (s.onDueDay) stages.push(0);
  // A monthly license is always due within a month, so long lead times would fire every time.
  if (cycle === 'monthly') stages = stages.filter((d) => d < 28);
  const reached = stages.filter((d) => d >= days);
  if (!reached.length) return null;
  const stage = Math.min(...reached);
  return stage === 0 ? 'due' : `before-${stage}`;
}

/** Licenses SQL shared with the per-license reminder: everything a reminder e-mail shows. */
export const MAIL_LICENSE_COLUMNS = `
  l.id, l.name, l.product, l.direction, l.amount::float8 AS amount, l.currency,
  l.billing_cycle AS "billingCycle", l.renewal_date AS "renewalDate", l.renewal_day AS "renewalDay",
  l.status, l.notes, l.contact_number AS "contactNumber",
  CASE WHEN c.id IS NULL THEN NULL ELSE json_build_object('name', c.name, 'contactPerson', c.contact_person, 'email', c.email, 'phone', c.phone) END AS contact`;

export type MailLicenseRow = MailLicense & { status: string; renewalDate: string | null; renewalDay: number | null };

export interface DigestItem extends MailItem {
  stage: string;
}

/** Everything that should go into today's summary and has not been sent yet. */
export async function collectDigestItems(s: ReminderSettings, today: string, db: Queryable = pool): Promise<DigestItem[]> {
  const { rows } = await db.query<MailLicenseRow>(
    `SELECT ${MAIL_LICENSE_COLUMNS}
       FROM licenses l LEFT JOIN contacts c ON c.id = l.contact_id
      WHERE l.status = 'active' AND l.direction = ANY($1)`,
    [s.directions],
  );
  const candidates: DigestItem[] = [];
  for (const l of rows) {
    const due = dueDateOf(l, today);
    if (!due) continue;
    const days = daysBetween(today, due);
    const stage = stageFor(days, l.billingCycle, s);
    if (stage) candidates.push({ license: l, due, days, stage });
  }
  if (!candidates.length) return [];

  const sent = await db.query<{ license_id: string; due_date: string; stage: string }>(
    'SELECT license_id, due_date, stage FROM reminder_marks WHERE license_id = ANY($1)',
    [candidates.map((c) => c.license.id)],
  );
  const done = new Set(sent.rows.map((r) => `${r.license_id}|${r.due_date}|${r.stage}`));
  return candidates.filter((c) => !done.has(`${c.license.id}|${c.due}|${c.stage}`)).sort((a, b) => a.days - b.days);
}

export type DigestResult =
  | { status: 'sent'; count: number }
  | { status: 'nothing' | 'disabled' | 'not_configured' | 'no_recipients' | 'busy'; count: 0 }
  | { status: 'failed'; count: number; error: string };

/**
 * Builds and sends today's summary. `manual` = an admin pressed "Send now":
 * it runs even when automatic reminders are switched off.
 */
export async function runDigest(manual?: { userId: string; email: string }): Promise<DigestResult> {
  const client = await pool.connect();
  try {
    const { rows } = await client.query<{ locked: boolean }>('SELECT pg_try_advisory_lock($1) AS locked', [LOCK_ID]);
    if (!rows[0]?.locked) return { status: 'busy', count: 0 };
    try {
      const s = await getReminderSettings(client);
      if (!mailEnabled()) return { status: 'not_configured', count: 0 };
      if (!s.enabled && !manual) return { status: 'disabled', count: 0 };
      if (!s.to.length) return { status: 'no_recipients', count: 0 };

      const today = todayIn(s.timezone);
      const items = await collectDigestItems(s, today, client);
      if (!items.length) {
        await setReminderState({ lastRunDate: today, retryAfter: null }, client);
        return { status: 'nothing', count: 0 };
      }

      const mail = renderDigest(items, today);
      const licenseIds = [...new Set(items.map((i) => i.license.id))];
      try {
        await sendMail({ to: s.to, cc: s.cc, ...mail, automated: !manual });
      } catch (err) {
        const error = describeMailError(err);
        console.error('[reminders] summary e-mail failed:', error);
        await logEmail({ kind: 'digest', subject: mail.subject, to: s.to, cc: s.cc, licenseIds, status: 'failed', error, sentBy: manual?.userId, sentByEmail: manual?.email }, client);
        await setReminderState({ retryAfter: Date.now() + RETRY_MS }, client);
        return { status: 'failed', count: items.length, error };
      }

      await client.query(
        `INSERT INTO reminder_marks (license_id, due_date, stage)
         SELECT * FROM unnest($1::uuid[], $2::date[], $3::text[])
         ON CONFLICT DO NOTHING`,
        [items.map((i) => i.license.id), items.map((i) => i.due), items.map((i) => i.stage)],
      );
      await logEmail({ kind: 'digest', subject: mail.subject, to: s.to, cc: s.cc, licenseIds, status: 'sent', sentBy: manual?.userId, sentByEmail: manual?.email }, client);
      await setReminderState({ lastRunDate: today, retryAfter: null }, client);
      console.log(`[reminders] summary sent: ${items.length} item(s) to ${s.to.length + s.cc.length} recipient(s)`);
      return { status: 'sent', count: items.length };
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => undefined);
    }
  } finally {
    client.release();
  }
}

/** Checks every few minutes whether today's summary is due. Returns a stop function. */
export function startReminderScheduler(): () => void {
  const tick = async () => {
    try {
      if (!config.mail.enabled) return;
      const s = await getReminderSettings();
      if (!s.enabled || !s.to.length) return;
      const state = await getReminderState();
      const today = todayIn(s.timezone);
      if (state.lastRunDate === today) return;
      if (hourIn(s.timezone) < s.sendHour) return;
      if (state.retryAfter && Date.now() < state.retryAfter) return;
      await runDigest();
    } catch (err) {
      console.error('[reminders] scheduler error:', (err as Error).message);
    }
  };
  const first = setTimeout(() => void tick(), 20_000);
  const timer = setInterval(() => void tick(), 5 * 60 * 1000);
  first.unref();
  timer.unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
